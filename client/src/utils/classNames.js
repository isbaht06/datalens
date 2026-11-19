// Joins class names and skips falsy values:
//   classNames('a', isActive && 'b', undefined)  ->  'a b'
export function classNames(...parts) {
  return parts.filter(Boolean).join(' ');
}