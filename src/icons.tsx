const P: Record<string, string> = {
  Overview: 'M3 20V10M9 20V4M15 20v-7M21 20V8',
  Orders: 'M5 3h14v18l-3.5-2-3.5 2-3.5-2L5 21zM9 8h6M9 12h6',
  Customers: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21c0-4 3-6.5 7-6.5s7 2.500 7 6.500M16 3.500a4 4 0 0 1 0 7M18.500 14.800c2.200.900 3.500 3 3.500 6.200',
  'Daily totals': 'M4 5h16v16H4zM4 10h16M8 2.500V6M16 2.500V6M8.500 15.500l2.500 2.200 4.500-4.700',
  Staff: 'M3 5h18v14H3zM9 12.500a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM5.800 16.200c.5-1.700 1.700-2.500 3.200-2.500s2.700.8 3.200 2.500M15 10h3.500M15 13.500h3.500',
  History: 'M4 12a8 8 0 1 0 2.600-5.900M4 3.500V8h4.500M12 7.500V12l3.200 2',
  'To do': 'M4 5h16v14H4zM4 14h5l1.500 2.500h3L15 14h5',
  'Marked today': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.200l2.800 2.800L16 9.500',
  'All open': 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  'In production': 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  Finished: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.200l2.800 2.800L16 9.500',
  Cancelled: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 9l6 6M15 9l-6 6',
  More: 'M4 7h16M4 12h16M4 17h16',
}
export const Icon = ({ name }: { name: string }) => <svg className="icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>
