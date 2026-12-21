export class ScanError extends Error {
  constructor(
    public code:
      | 'invalid'
      | 'ssrf'
      | 'dns'
      | 'timeout'
      | 'tls'
      | 'network'
      | 'navigation'
      | 'policy'
      | 'busy',
    message: string,
  ) {
    super(message);
    this.name = 'ScanError';
  }
}
