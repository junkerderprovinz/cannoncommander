import { describe, expect, it } from 'vitest';
import { msg } from '../../../../testing/generate/legacy.mjs';
import { readCfb } from './cfb';
import { readEml, readMsg } from './mail';

const latin1 = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const utf8 = (s: string) => new TextEncoder().encode(s);

describe('mails saved as eml', () => {
  it('reads the headers, with encoded words in any charset', () => {
    const m = readEml(utf8([
      'From: =?UTF-8?Q?J=C3=B6rg_M=C3=BCller?= <joerg@example.org>',
      'To: anna@example.org,',
      ' bert@example.org',
      'Subject: =?ISO-8859-1?B?U3RldWVyIGb8ciAyMDI1?=',
      'Date: Tue, 03 Nov 2026 09:15:00 +0100',
      '',
      'Hallo',
    ].join('\r\n')));
    expect(m.from).toBe('Jörg Müller <joerg@example.org>');
    expect(m.to).toBe('anna@example.org, bert@example.org');
    expect(m.subject).toBe('Steuer für 2025');
    expect(m.date?.toISOString()).toBe('2026-11-03T08:15:00.000Z');
    expect(m.text).toBe('Hallo');
  });

  it('takes the text and the HTML of an alternative and lists the attachments', () => {
    const m = readEml(latin1([
      'Subject: Rechnung',
      'Content-Type: multipart/mixed; boundary="aussen"',
      '',
      '--aussen',
      'Content-Type: multipart/alternative; boundary=innen',
      '',
      '--innen',
      'Content-Type: text/plain; charset=iso-8859-1',
      'Content-Transfer-Encoding: quoted-printable',
      '',
      'Gr=FC=DFe aus Wien, die Zeile ist lang und geht hier =',
      'weiter.',
      '--innen',
      'Content-Type: text/html; charset=utf-8',
      'Content-Transfer-Encoding: base64',
      '',
      btoa(String.fromCharCode(...utf8('<p>Grüße</p>'))),
      '--innen--',
      '--aussen',
      'Content-Type: application/pdf; name="rechnung.pdf"',
      'Content-Disposition: attachment; filename="rechnung.pdf"',
      'Content-Transfer-Encoding: base64',
      '',
      'JVBERi0xLjQK',
      '--aussen--',
    ].join('\n')));
    expect(m.text).toBe('Grüße aus Wien, die Zeile ist lang und geht hier weiter.');
    expect(m.html).toBe('<p>Grüße</p>');
    expect(m.files).toEqual(['rechnung.pdf']);
  });
});

describe('mails saved by Outlook', () => {
  const sample = () => new Uint8Array(msg({
    subject: 'Angebot Dachboden', from: 'Jörg Müller', email: 'joerg@example.org', to: 'Anna; Bert', cc: 'Clara',
    body: 'Hallo Anna,\r\nanbei das Angebot.', html: '<p>Hallo Anna</p>', date: new Date(Date.UTC(2026, 10, 3, 8, 15)),
    files: ['angebot.pdf', 'plan.png'],
  }));

  it('finds the streams of a compound file, also those in storages', () => {
    const streams = readCfb(sample());
    expect(new TextDecoder('utf-16le').decode(streams.get('__substg1.0_0037001F'))).toBe('Angebot Dachboden');
    expect(new TextDecoder('utf-16le').decode(streams.get('__attach_version1.0_#00000001/__substg1.0_3707001F'))).toBe('plan.png');
  });

  it('reads the headers, the bodies, the time and the attachments', () => {
    const m = readMsg(sample());
    expect(m).toEqual({
      subject: 'Angebot Dachboden', from: 'Jörg Müller <joerg@example.org>', to: 'Anna; Bert', cc: 'Clara',
      date: new Date(Date.UTC(2026, 10, 3, 8, 15)), text: 'Hallo Anna,\r\nanbei das Angebot.', html: '<p>Hallo Anna</p>', files: ['angebot.pdf', 'plan.png'],
    });
  });

  it('reads a stream larger than the mini stream holds', () => {
    const long = 'Zeile mit Text. '.repeat(600);
    const m = readMsg(new Uint8Array(msg({ subject: 'Lang', from: 'A', email: 'a@example.org', to: 'B', body: long, date: new Date(0) })));
    expect(m.text).toBe(long);
  });

  it('turns down what is no compound file', () => {
    expect(() => readCfb(utf8('Subject: kein msg'))).toThrow();
  });
});
