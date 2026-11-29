// Saved travellers (server: modules/travellers): my passengers, kept to fill the passenger form next time.
import { api } from './client.js'

export const listTravellers = () => api('/travellers')
// travellers: [{ name, age, gender }] (1–6); a name already saved is updated
export const saveTravellers = (travellers) => api('/travellers', { method: 'POST', body: { travellers } })
export const forgetTraveller = (id) => api(`/travellers/${encodeURIComponent(id)}`, { method: 'DELETE' })
