export default t =>
  t
    .replace('test', 'src')
    .replace('test-summary-layout.', 'test-summary.')
    .replace(/\.[^.]+$/, '') + '.*'
