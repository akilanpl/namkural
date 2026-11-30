const paths = {
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
  work: 'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 11h1m3 0h4m-8 5h1m3 0h4',
  kit: 'M8 20a5 5 0 0 1-7-7L13 1a5 5 0 0 1 7 7zM7 7l7 7',
  profile: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  mic: 'M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-4 0h8',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3',
  age: 'M4 21h16M5 21v-8h14v8M5 16c2 2 4-2 7 0s5-2 7 0M8 13v-3m4 3v-3m4 3v-3',
  pin: 'M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Zm-5 0a3 3 0 1 0-6 0 3 3 0 0 0 6 0Z',
  phone: 'M5 3h4l2 5-3 2c2 3 3 4 6 6l2-3 5 2v4c0 2-3 3-6 2C8 19 5 16 3 9 2 6 3 3 5 3Z',
  brand: 'M3 10v4m4-6v8m5-11v14m5-11v8m4-6v4',
} as const

export function InterfaceIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none"
    stroke="currentColor" strokeWidth={name === 'brand' ? 2.7 : 1.8} strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}
