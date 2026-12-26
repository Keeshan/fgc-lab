"""Local only. The emulator serves each CloudFront distribution on a random port.
This gives it one fixed port, passing the bytes through untouched."""
import asyncio
import pathlib

PORT_FILE = pathlib.Path('/shared/port')


async def pipe(reader, writer):
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
    except ConnectionError:
        pass
    finally:
        writer.close()


async def handle(reader, writer):
    try:
        up_reader, up_writer = await asyncio.open_connection('127.0.0.1', int(PORT_FILE.read_text()))
    except (OSError, ValueError):
        writer.close()
        return
    await asyncio.gather(pipe(reader, up_writer), pipe(up_reader, writer))


async def main():
    server = await asyncio.start_server(handle, '0.0.0.0', 8443)
    async with server:
        await server.serve_forever()


asyncio.run(main())
