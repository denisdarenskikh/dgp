import crypto from 'node:crypto';

const common = new Set([
  'passwordpassword', '123456789012345', 'qwertyuiopasdfgh', 'adminadminadmin',
  'парольпарольпароль', 'dit-admin-password', 'administrator123'
]);

export function passwordProblem(password) {
  if (typeof password !== 'string') return 'Проверьте пароль.';
  if (password.length < 15) return 'Пароль должен быть не короче 15 символов.';
  if (password.length > 256) return 'Пароль должен быть не длиннее 256 символов.';
  if (common.has(password.toLowerCase())) return 'Этот пароль слишком распространён.';
  return '';
}

function derive(password, nonce) {
  return crypto.argon2Sync('argon2id', {
    message: Buffer.from(password),
    nonce,
    parallelism: 1,
    tagLength: 32,
    memory: 65536,
    passes: 3
  });
}

export async function hashPassword(password) {
  const nonce = crypto.randomBytes(16);
  const hash = derive(password, nonce);
  return `argon2id$${nonce.toString('hex')}$${Buffer.from(hash).toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const [kind, nonceHex, hashHex] = stored.split('$');
  if (kind !== 'argon2id' || !nonceHex || !hashHex) return false;
  const hash = derive(password, Buffer.from(nonceHex, 'hex'));
  const left = Buffer.from(hash);
  const right = Buffer.from(hashHex, 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
