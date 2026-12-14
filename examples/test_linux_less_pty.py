"""Opt-in local less terminal exercise; no real log or changes to the host."""
import errno
import os
from pathlib import Path
import select
import shutil
import subprocess
from tempfile import TemporaryDirectory
import time
import unittest


@unittest.skipUnless(os.environ.get("LESS_PTY_LAB") == "1", "Opt-in terminal exercise.")
@unittest.skipUnless(os.name == "posix" and shutil.which("less"), "Requires POSIX and less.")
class InteractiveLessTest(unittest.TestCase):
    def test_search_and_quit_in_a_terminal(self):
        import fcntl
        import pty
        import struct
        import termios

        with TemporaryDirectory(prefix="training-less-") as work:
            log = Path(work) / "run.log"
            first = b"START_FIXTURE"
            error = b"ERROR fixture checkout timed out"
            content = first + b"\n" + b"INFO fixture progress\n" * 100 + error + b"\n"
            log.write_bytes(content)
            env = {"TERM": "xterm", "LC_ALL": "C", "HOME": work}
            args = [shutil.which("less"), "--", str(log)]
            redirected = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                                        env=env, check=True, timeout=5)
            self.assertEqual(redirected.stdout, content)

            master, slave = pty.openpty()
            child = None
            output = bytearray()
            try:
                fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 12, 80, 0, 0))
                child = subprocess.Popen(args, stdin=slave, stdout=slave, stderr=slave, env=env)
                os.close(slave)
                slave = None

                def wait_for(mark):
                    deadline = time.monotonic() + 5
                    while mark not in output:
                        available, _, _ = select.select([master], [], [], max(0, deadline - time.monotonic()))
                        self.assertTrue(available, f"Missing terminal marker: {mark!r}")
                        try:
                            batch = os.read(master, 4096)
                        except OSError as err:
                            if err.errno != errno.EIO:
                                raise
                            batch = b""
                        self.assertTrue(batch, f"Terminal closed before marker: {mark!r}")
                        output.extend(batch)

                wait_for(first)
                self.assertNotIn(error, output)
                os.write(master, b"/ERROR\n")
                wait_for(b"fixture checkout timed out")
                self.assertIsNone(child.poll(), "Pager should wait for a quit command")
                os.write(master, b"q")
                self.assertEqual(child.wait(timeout=5), 0)
            finally:
                if child is not None and child.poll() is None:
                    child.kill()
                    child.wait(timeout=5)
                os.close(master)
                if slave is not None:
                    os.close(slave)
            self.assertEqual(log.read_bytes(), content)


if __name__ == "__main__":
    unittest.main()
