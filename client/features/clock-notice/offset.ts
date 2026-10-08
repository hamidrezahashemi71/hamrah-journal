/** A broker offset as he reads it on the broker's own screens: `+03:00`, `-04:30`. Latin digits, always. */
export function formatOffset(minutes: number): string {
  const whole = Math.abs(minutes)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${minutes < 0 ? '-' : '+'}${pad(Math.floor(whole / 60))}:${pad(whole % 60)}`
}
