// Bolek HRIS SMTP sender — protocol-compatible with BolekPad's SES SMTP client.
 // Cloudflare Workers/Pages runtime: use TCP sockets, STARTTLS (587/2587) or implicit TLS (465/2465).
// Never use Node SMTP libraries or the SES HTTPS API in this edge handler.
 // @ts-ignore cloudflare:sockets is provided by the Cloudflare runtime.
import { connect } from 'cloudflare:sockets';

const enc = new TextEncoder();
const dec = new TextDecoder();
class SmtpError extends Error {
  constructor(message: string, public code = 0) { super(message); this.name = 'SmtpError'; }
}
class ReplyReader {
  private reader: ReadableStreamDefaultReader<Uint8Array>;
  private buffer = '';
  private done = false;
  constructor(readable: ReadableStream<Uint8Array>) { this.reader = readable.getReader(); }
  async readLine(): Promise<string> {
    for (;;) {
      const i = this.buffer.indexOf('\n');
      if (i !== -1) { const line = this.buffer.slice(0, i).replace(/\r$/, ''); this.buffer = this.buffer.slice(i + 1); return line; }
      if (this.done) throw new SmtpError('SMTP server closed the connection unexpectedly.');
      const { value, done } = await this.reader.read();
      if (done) { this.done = true; if (!this.buffer) throw new SmtpError('SMTP server closed the connection unexpectedly.'); continue; }
      this.buffer += dec.decode(value, { stream: true });
      if (this.buffer.length > 65536) throw new SmtpError('SMTP server sent an oversized reply.');
    }
  }
  async readReply(): Promise<{code:number;text:string}> {
    const lines: string[] = []; let code = 0;
    for (;;) { const line = await this.readLine(); lines.push(line); code = Number.parseInt(line.slice(0,3),10);
      if (!Number.isInteger(code)) throw new SmtpError('Malformed SMTP reply.');
      if (line.charAt(3) !== '-') break;
      if (lines.length > 64) throw new SmtpError('SMTP server sent too many reply lines.');
    }
    return { code, text: lines.join('\n') };
  }
  release() { try { this.reader.releaseLock(); } catch {} }
}
function b64(value: string): string { let s=''; for (const b of enc.encode(value)) s += String.fromCharCode(b); return btoa(s); }
function header(value: string): string {
  if (/[\x00-\x1F\x7F]/.test(value)) throw new SmtpError('Invalid email header value',400);
  return /^[\x20-\x7E]*$/.test(value) ? value : `=?UTF-8?B?${b64(value)}?=`;
}
function dotStuff(raw: string): string { return raw.replace(/\r?\n/g,'\r\n').replace(/^\./gm,'..'); }
export class SmtpClient {
  private socket: any = null; private writer: WritableStreamDefaultWriter<Uint8Array> | null = null; private replies: ReplyReader | null = null;
  constructor(private options: {hostname:string;port:number;implicitTls:boolean}) {}
  private attach(socket:any) { this.socket=socket; this.writer=socket.writable.getWriter(); this.replies=new ReplyReader(socket.readable); }
  private detach() { this.replies?.release(); try { this.writer?.releaseLock(); } catch {} this.writer=null; this.replies=null; }
  private async send(line:string) { await this.writer!.write(enc.encode(line+'\r\n')); }
  private async command(line:string|null, expected:number[], label:string) {
    if(line!==null) await this.send(line); const reply=await this.replies!.readReply();
    if(!expected.includes(reply.code)) throw new SmtpError(`${label} failed: ${reply.text}`,reply.code); return reply;
  }
  async connect() {
    const socket=connect({hostname:this.options.hostname,port:this.options.port},{secureTransport:this.options.implicitTls?'on':'starttls',allowHalfOpen:false});
    this.attach(socket); await this.command(null,[220],'Connect'); await this.command(`EHLO ${this.options.hostname}`,[250],'EHLO');
    if(!this.options.implicitTls) { await this.command('STARTTLS',[220],'STARTTLS'); this.detach(); const secure=this.socket.startTls(); this.attach(secure); await this.command(`EHLO ${this.options.hostname}`,[250],'EHLO over TLS'); }
  }
  async login(username:string,password:string) { await this.command('AUTH LOGIN',[334],'AUTH LOGIN'); await this.command(b64(username),[334],'SMTP username'); await this.command(b64(password),[235],'SMTP authentication'); }
  async sendMessage(from:string,to:string[],subject:string,text:string,html:string,fromName:string) {
    await this.command(`MAIL FROM:<${from}>`,[250],'MAIL FROM');
    for(const recipient of to) await this.command(`RCPT TO:<${recipient}>`,[250,251],'RCPT TO');
    await this.command('DATA',[354],'DATA');
    const boundary=`----bolek-hris-${crypto.randomUUID()}`;
    const raw=[
      `From: ${header(fromName || 'Bolek HRIS')} <${from}>`,`To: ${to.join(', ')}`,`Subject: ${header(subject)}`,
      `Message-ID: <${crypto.randomUUID()}@bolek-hris>`,`Date: ${new Date().toUTCString()}`,'MIME-Version: 1.0',
      'X-Mailer: Bolek HRIS','Content-Type: multipart/alternative; boundary="'+boundary+'"','',
      '--'+boundary,'Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: 8bit','',text,'',
      '--'+boundary,'Content-Type: text/html; charset=UTF-8','Content-Transfer-Encoding: 8bit','',html,'','--'+boundary+'--'
    ].join('\r\n');
    await this.writer!.write(enc.encode(dotStuff(raw)+'\r\n.\r\n'));
    const reply=await this.replies!.readReply(); if(reply.code!==250) throw new SmtpError(`SMTP message rejected: ${reply.text}`,reply.code);
  }
  async quit() { try { await this.send('QUIT'); } catch {} await this.close(); }
  async close() { this.detach(); try { await this.socket?.close(); } catch {} this.socket=null; }
}
export async function sendSmtpEmail(env: {
  SES_SMTP_HOST?:string; SES_SMTP_PORT?:string; SES_SMTP_REGION?:string; SES_SMTP_USERNAME?:string; SES_SMTP_PASSWORD?:string;
  EMAIL_FROM?:string; EMAIL_FROM_NAME?:string;
}, to:string, subject:string, text:string, html:string): Promise<void> {
  const host=(env.SES_SMTP_HOST||'').trim(), port=Number.parseInt((env.SES_SMTP_PORT||'587').trim(),10);
  const username=(env.SES_SMTP_USERNAME||'').trim(), password=env.SES_SMTP_PASSWORD||'';
  const rawFrom=(env.EMAIL_FROM||'hello@work.jelvan.pro').trim();
  const from=(rawFrom.match(/<([^<>]+)>/)?.[1]||rawFrom).trim();
  if(!host||!username||!password||!from) throw new Error('SMTP_NOT_CONFIGURED');
  if(![465,587,2465,2587].includes(port)) throw new Error('SMTP_PORT_UNSUPPORTED');
  if(!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]{2,}$/.test(from)) throw new Error('SMTP_SENDER_INVALID');
  const client=new SmtpClient({hostname:host,port,implicitTls:port===465||port===2465});
  try { await client.connect(); await client.login(username,password); await client.sendMessage(from,[to],subject,text,html,(env.EMAIL_FROM_NAME||'Bolek HRIS').trim()); await client.quit(); }
  catch(error) { await client.close(); throw error; }
}
