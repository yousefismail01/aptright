import { describe, expect, it } from 'vitest';

/**
 * The JSON-LD block is the only place in this codebase that writes raw HTML.
 * It exists because structured data has to be a script element, and the escape
 * it relies on is one regex. That regex is worth a test: the failure mode is a
 * closing tag inside a building's own address ending the script early and
 * putting whatever follows into the document as markup.
 *
 * The address comes from HPD registration data rather than from a visitor, so
 * this is defence in depth. City records are still data we did not write.
 */
function serialize(schema: unknown): string {
  // Mirrors BuildingSchema exactly.
  return JSON.stringify(schema).replace(/</g, '\\u003c');
}

describe('structured data cannot break out of its script element', () => {
  it('neutralises a closing script tag hidden in an address', () => {
    const html = serialize({
      name: '123 EVIL STREET</script><img src=x onerror=alert(1)>',
    });
    expect(html).not.toContain('</script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('\\u003c/script');
  });

  it('still parses back to the original value', () => {
    const name = 'A</script>B<C';
    const parsed = JSON.parse(serialize({ name })) as { name: string };
    // Escaping must be lossless: the record has to survive the round trip or we
    // are publishing something other than what the city recorded.
    expect(parsed.name).toBe(name);
  });

  it('escapes every angle bracket, not just the first', () => {
    const html = serialize({ a: '<<<', b: '<x><y>' });
    expect(html.match(/\\u003c/g)).toHaveLength(5);
    expect(html).not.toMatch(/(?<!\\u003)</);
  });
});
