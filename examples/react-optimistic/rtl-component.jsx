import React, {useState} from 'react';

export function InviteForm({onValidate = value => value.trim().includes('@')}) {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');

  function submit(event) {
    event.preventDefault();
    if (!onValidate(email)) {
      setMessage('Enter a valid email address.');
      return;
    }
    setMessage(`Invite ready for ${email.trim()}.`);
  }

  return <form noValidate onSubmit={submit}>
    <label htmlFor="invite-email">Email address</label>
    <input id="invite-email" type="email" value={email} onChange={event => { setEmail(event.target.value); setMessage(''); }}
      aria-invalid={message === 'Enter a valid email address.'} aria-describedby={message === 'Enter a valid email address.' ? 'invite-message' : undefined} />
    <button type="submit">Validate invite</button>
    <p id="invite-message" role={message === 'Enter a valid email address.' ? 'alert' : 'status'}>{message}</p>
  </form>;
}
