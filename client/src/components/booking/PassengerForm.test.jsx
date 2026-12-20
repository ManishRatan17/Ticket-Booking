import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { PassengerForm } from './PassengerForm.jsx'

function recipientField(props) {
  const html = renderToStaticMarkup(<PassengerForm slots={[]} {...props} />)
  return html.match(/<input[^>]*id="bookingEmail"[^>]*>/)[0]
}

test('a new booking starts with a blank, editable, required ticket recipient', () => {
  const field = recipientField({ email: 'account@example.com' })
  expect(field).toContain('value=""')
  expect(field).toContain('required')
  expect(field).not.toMatch(/readonly|disabled/i)
})

test('editing this booking restores its recipient', () => {
  expect(recipientField({ initialEmail: 'friend@example.com' })).toContain('value="friend@example.com"')
})
