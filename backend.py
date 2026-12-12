"""Loopback HTTP service for the standalone Electron player."""

import asyncio
import hmac
import json
import os
import sys
from pathlib import Path

from aiohttp import web
from yandex_music_service import AUDIO_PATH, CAPABILITY, MusicSession, relay_audio


async def start(key, shell, player, data, mobile=False, music=None):
    shell, player, data = (Path(path).resolve() for path in (shell, player, data))
    manifest = json.loads((player / 'manifest.json').read_text(encoding='utf-8'))
    prefix = f"/store-apps/yandex-music-95/{manifest['version']}/"
    if music is None:
        music = MusicSession(data / 'account.json')
    origin = ''

    @web.middleware
    async def local_only(request, handler):
        if request.host != origin.removeprefix('http://'):
            raise web.HTTPForbidden()
        return await handler(request)

    async def asset(request):
        filepath = (player / request.match_info['name']).resolve()
        if not filepath.is_relative_to(player) or not filepath.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(filepath, headers={
            'Access-Control-Allow-Origin': '*',
            'Content-Security-Policy': (
                "default-src 'none'; script-src " + origin + prefix +
                "; style-src " + origin + prefix + " 'unsafe-inline'; font-src " + origin + prefix + " data:" +
                "; img-src " + origin + prefix + " data: https://avatars.yandex.net https://avatars.mds.yandex.net"
                " https://music-avatars.music.yandex.net https://raw.githubusercontent.com/fcensor-data/;"
                " media-src " + origin + AUDIO_PATH + "; object-src 'none'; base-uri 'none'; form-action 'none';"
                " frame-ancestors " + origin),
        })

    async def shell_file(request):
        filename = request.path.lstrip('/') or 'index.html'
        filepath = player / 'icon.png' if filename == 'window-icon.png' else shell / filename
        mobile_script = f' {origin}/mobile-bridge.js' if mobile else ''
        if mobile and filename == 'index.html':
            filepath = shell / 'mobile.html'
        return web.FileResponse(filepath, headers={
            'Content-Security-Policy': (
                f"default-src 'none'; script-src {origin}/host.js{mobile_script}; style-src {origin}/host.css;"
                f" img-src {origin}/window-icon.png;"
                f" frame-src {origin}{prefix}; connect-src {origin}/player-path; object-src 'none';"
                " base-uri 'none'; form-action 'none'; frame-ancestors 'none'"),
            'X-Content-Type-Options': 'nosniff',
        })

    async def command(request):
        if not hmac.compare_digest(request.headers.get('X-Desktop-Key', ''), key):
            raise web.HTTPForbidden()
        payload = await request.json()
        if not isinstance(payload, dict) or not isinstance(payload.get('action'), str):
            raise web.HTTPBadRequest(text='Invalid command')
        return web.json_response(await music.command(payload))

    async def audio(request):
        capability = request.match_info['key']
        if not CAPABILITY.fullmatch(capability) or not (url := music.audio_url(capability)):
            raise web.HTTPNotFound()
        return await relay_audio(request, url, music.audio_slots, lambda: music.audio_url(capability) == url)

    app = web.Application(client_max_size=16_384, middlewares=[local_only])
    for path in ('/', '/host.js', '/host.css', '/window-icon.png'):
        app.router.add_get(path, shell_file)
    if mobile:
        app.router.add_get('/mobile-bridge.js', shell_file)
    app.router.add_get('/player-path', lambda request: web.json_response(prefix + 'index.html'))
    app.router.add_get(prefix + '{name:.+}', asset)
    app.router.add_post('/music-command', command)
    app.router.add_get(AUDIO_PATH + '{key}', audio, allow_head=False)
    runner = web.AppRunner(app, access_log=None)
    await runner.setup()
    site = web.TCPSite(runner, '127.0.0.1', 0)
    await site.start()
    host, port = runner.addresses[0]
    origin = f'http://{host}:{port}'
    return runner, port


async def main():
    runner, port = await start(
        os.environ.pop('Y95_DESKTOP_KEY'),
        os.environ['Y95_DESKTOP_SHELL'],
        os.environ['Y95_DESKTOP_PLAYER'],
        os.environ['Y95_DESKTOP_DATA'],
    )
    print(json.dumps({'port': port}), flush=True)
    try:
        await asyncio.to_thread(sys.stdin.buffer.read, 1)
    finally:
        await runner.cleanup()


if __name__ == '__main__':
    asyncio.run(main())
