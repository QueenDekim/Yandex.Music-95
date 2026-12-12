import asyncio
import json
from pathlib import Path
from queue import Queue
from threading import Thread

from backend import start
from aiohttp import web
from yandex_music_service import MusicSession

service = None


def command(payload):
    loop, music = service

    async def execute():
        try:
            return {'value': await music.command(json.loads(payload))}
        except web.HTTPException as error:
            return {'error': error.text}

    future = asyncio.run_coroutine_threadsafe(execute(), loop)
    try:
        return json.dumps(future.result(timeout=23))
    except TimeoutError:
        future.cancel()
        return json.dumps({'error': 'Music service timed out'})


def launch(key, assets, data):
    assets = Path(assets)
    ready = Queue(maxsize=1)

    async def serve():
        global service
        try:
            music = MusicSession(Path(data) / 'account.json')
            runner, port = await start(key, assets / 'shell', assets / 'player', data, mobile=True, music=music)
        except Exception as error:
            ready.put(error)
            return
        service = asyncio.get_running_loop(), music
        ready.put(port)
        try:
            await asyncio.Event().wait()
        finally:
            await runner.cleanup()

    Thread(target=lambda: asyncio.run(serve()), daemon=True).start()
    result = ready.get(timeout=20)
    if isinstance(result, Exception):
        raise result
    return result
