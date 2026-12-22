import fs from 'node:fs';

/** 개발 서버 전용: 휴대폰에서 난 오류를 device.log 로 받는다. 배포본에는 들어가지 않는다. */
export default function deviceLog() {
  return {
    name: 'device-log',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__log', (req, res) => {
        let body = '';
        req.on('data', (d) => { if (body.length < 20000) body += d; });
        req.on('end', () => { fs.appendFileSync('device.log', `${new Date().toISOString()} ${req.headers['x-forwarded-for'] || req.socket.remoteAddress} ${body}\n`); res.statusCode = 204; res.end(); });
      });
    },
  };
}
