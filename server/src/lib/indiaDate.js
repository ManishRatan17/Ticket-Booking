// "Today" for travel: a calendar day in India (trips are sold for Indian dates, whatever the server's
// own time zone is). As YYYY-MM-DD, so it compares correctly as a string with another YYYY-MM-DD.
export const TIME_ZONE = 'Asia/Kolkata';

export function todayInIndia(now = Date.now()) {
  return new Date(now).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
}

// A travel date must be today or later: you can't book a journey in the past.
export function isPastTravelDate(date, now = Date.now()) {
  return date < todayInIndia(now);
}
