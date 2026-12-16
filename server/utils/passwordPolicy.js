// Password rules for NEW passwords (register). Login never uses these, so old users are not locked out.
// bcrypt only reads the first 72 BYTES of a password, so we refuse anything longer instead of silently cutting it.
const MAX_BYTES = 72;

// Compared in lower case. Only passwords that would otherwise pass the 4-class rule need to be here.
const COMMON_PASSWORDS = new Set([
  'password1!', 'password@1', 'password@123', 'password123!', 'password#1',
  'p@ssw0rd', 'p@ssword1', 'p@ssw0rd1', 'p@ssw0rd123', 'passw0rd!',
  'admin@123', 'admin@1234', 'welcome@123', 'welcome@1', 'qwerty@123',
  'qwerty123!', 'abc@12345', 'abcd@1234', 'india@123', 'india@1234',
  'letmein@123', 'iloveyou@1', 'test@1234', 'user@1234', 'changeme@1',
]);

// Returns an error message (string) or null when the password is fine.
export function checkPassword(password) {
  if (typeof password !== 'string') return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(password, 'utf8') > MAX_BYTES) {
    return 'Password is too long (maximum 72 bytes, about 72 characters)';
  }
  if (!/\p{Ll}/u.test(password)) return 'Password needs a lowercase letter';
  if (!/\p{Lu}/u.test(password)) return 'Password needs an uppercase letter';
  if (!/\p{N}/u.test(password)) return 'Password needs a number';
  if (!/[^\p{L}\p{N}\s]/u.test(password)) return 'Password needs a special character, for example ! @ # $';
  if (COMMON_PASSWORDS.has(password.toLowerCase())) return 'This password is too common, choose another one';
  return null;
}