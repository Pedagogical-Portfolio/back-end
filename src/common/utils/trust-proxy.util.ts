// Número de proxies na frente da API (Render): sem isso o Express vê o IP do proxy e todo mundo divide o mesmo limite.
export function parseTrustProxyHops(value: string | undefined): number | false {
  const hops = Number.parseInt(value ?? '', 10);
  return Number.isInteger(hops) && hops > 0 ? hops : false;
}
