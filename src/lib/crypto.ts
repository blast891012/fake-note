export async function hashPassword(pw: string): Promise<string> {
  const salted = `fake-note:${pw}`;
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salted));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `plain:${salted}`;
}
