// Express capstone: middleware chain + error handling core.
// Same contract as Express: (req, res, next), 4-arg error handlers,
// respond once, next(err) skips to error middleware.

export function createApp() {
  const stack = [];
  const app = {
    use(fn) { stack.push(fn); return app; },
    async handle(req, res) {
      let index = 0;
      const next = async (err) => {
        if (res.finished) return;
        const fn = stack[index++];
        if (!fn) {
          if (err) { res.status = 500; res.body = { error: "internal" }; res.finished = true; }
          else { res.status = 404; res.body = { error: "not found" }; res.finished = true; }
          return;
        }
        const isErrorHandler = fn.length === 4;
        if (err && !isErrorHandler) return next(err);
        if (!err && isErrorHandler) return next();
        try {
          if (isErrorHandler) await fn(err, req, res, next);
          else await fn(req, res, next);
        } catch (caught) {
          return next(caught);
        }
      };
      await next();
      return res;
    },
  };
  return app;
}

export const jsonError = (status, message) => Object.assign(new Error(message), { status, expose: true });

export function errorHandler(err, req, res, next) {
  res.status = err.status ?? 500;
  res.body = { error: err.expose ? err.message : "internal" };
  res.finished = true;
}
