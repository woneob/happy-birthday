// 휴대폰 마이크는 https 에서만 열린다. 이미 실행 중인 `pnpm dev`(4322) 앞에 자체 서명 https(4323)를 세운다.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { networkInterfaces } from 'node:os';
import { getCertificate } from '@vitejs/plugin-basic-ssl';

const TO = 4322, PORT = 4323;
const pem = await getCertificate('node_modules/.cache/phone-ssl');
const server = https.createServer({ key: pem, cert: pem }, (req, res) => {
  const up = http.request({ host: '127.0.0.1', port: TO, path: req.url, method: req.method, headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }); res.end('먼저 pnpm dev 를 실행해 주세요.'); });
  req.pipe(up);
});
// 파일을 고치면 새로고침되도록 웹소켓도 잇는다
server.on('upgrade', (req, socket, head) => {
  const up = net.connect(TO, '127.0.0.1', () => {
    up.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
    up.write(head); up.pipe(socket).pipe(up);
  });
  for (const s of [up, socket]) s.on('error', () => { up.destroy(); socket.destroy(); });
});
// 휴대폰이 어느 단계에서 막히는지 남긴다: 도착 → 보안 연결 → 페이지 요청
const log = (socket, ...m) => console.log(new Date().toLocaleTimeString('ko-KR'), socket.remoteAddress ?? '?', ...m);
server.on('connection', (s) => log(s, '도착'));
server.on('secureConnection', (s) => log(s, '보안 연결됨', s.getProtocol()));
server.on('tlsClientError', (e, s) => log(s, '보안 연결 실패', e.code ?? e.message));
server.on('request', (req) => { if (req.headers.accept?.includes('text/html')) log(req.socket, '페이지', req.url); });
server.listen(PORT, '0.0.0.0', () => {
  for (const n of Object.values(networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`https://${n.address}:${PORT}/`);
});
