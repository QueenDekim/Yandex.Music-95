import asyncio
from pathlib import Path
from queue import Queue
from threading import Thread

from backend import start


def launch(key, assets, data):
    assets = Path(assets)
    ready = Queue(maxsize=1)

    async def serve():
        try:
            runner, port = await start(key, assets / 'shell', assets / 'player', Path(data), mobile=True)
        except Exception as error:
            ready.put(error)
            return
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
