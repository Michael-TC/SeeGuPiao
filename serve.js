// 本地静态服务：端口固定 8083，启动命令 node serve.js
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8083;
const HOST = '127.0.0.1';
const ROOT = __dirname;

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.ttf': 'font/ttf',
    '.ico': 'image/x-icon'
};

function send(res, status, body, type) {
    res.writeHead(status, {
        'Content-Type': type || 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    res.end(body);
}

const server = http.createServer(function (req, res) {
    let pathname;
    try {
        pathname = decodeURIComponent(new URL(req.url, 'http://' + HOST).pathname);
    } catch (e) {
        send(res, 400, 'Bad Request');
        return;
    }
    if (pathname === '/') pathname = '/index.html';
    const target = path.normalize(path.join(ROOT, pathname));
    if (!target.startsWith(ROOT)) {
        send(res, 403, 'Forbidden');
        return;
    }
    fs.stat(target, function (err, stat) {
        if (err || !stat.isFile()) {
            send(res, 404, 'Not Found');
            return;
        }
        const ext = path.extname(target).toLowerCase();
        fs.readFile(target, function (readErr, data) {
            if (readErr) {
                send(res, 500, 'Internal Server Error');
                return;
            }
            send(res, 200, data, MIME[ext] || 'application/octet-stream');
        });
    });
});

server.on('error', function (err) {
    if (err.code === 'EADDRINUSE') {
        console.error('端口 ' + PORT + ' 已被占用，请先关闭占用该端口的进程');
    } else {
        console.error('服务启动失败：' + err.message);
    }
    process.exit(1);
});

server.listen(PORT, HOST, function () {
    console.log('静态服务已启动：http://' + HOST + ':' + PORT + '/');
});