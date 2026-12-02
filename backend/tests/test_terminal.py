import asyncio

from fastapi.testclient import TestClient

from app.api.v1 import terminal
from app.main import app


class FakeStdin:
    def __init__(self):
        self.writes = []

    def write(self, data: str):
        self.writes.append(data)

    async def drain(self):
        pass


class FakeStdout:
    async def read(self, _size: int):
        await asyncio.Event().wait()


class FakeProcess:
    def __init__(self):
        self.stdin = FakeStdin()
        self.stdout = FakeStdout()
        self.terminal_sizes = []
        self.closed = False

    def close(self):
        self.closed = True

    def change_terminal_size(self, cols: int, rows: int):
        self.terminal_sizes.append((cols, rows))


class FakeConnection:
    def __init__(self, process: FakeProcess):
        self.process = process
        self.create_process_options = None
        self.closed = False

    async def create_process(self, **kwargs):
        self.create_process_options = kwargs
        return self.process

    def close(self):
        self.closed = True


def test_command_sends_terminal_enter(monkeypatch):
    process = FakeProcess()
    connection = FakeConnection(process)

    async def fake_connect(*_args, **_kwargs):
        return connection

    monkeypatch.setattr(terminal.asyncssh, "connect", fake_connect)

    with TestClient(app) as client:
        with client.websocket_connect("/ws/terminal") as websocket:
            websocket.send_json({
                "action": "connect",
                "host": "192.0.2.1",
                "port": 22,
                "username": "test",
                "password": "test",
            })
            assert websocket.receive_json()["status"] == "connected"

            websocket.send_json({
                "action": "command",
                "target": "all",
                "command": "whoami",
            })
            assert websocket.receive_json()["status"] == "connected"

    assert process.stdin.writes == ["whoami\r"]
    assert connection.create_process_options == {"term_type": "xterm", "term_size": (80, 24)}


def test_resize_updates_terminal_dimensions(monkeypatch):
    process = FakeProcess()
    connection = FakeConnection(process)

    async def fake_connect(*_args, **_kwargs):
        return connection

    monkeypatch.setattr(terminal.asyncssh, "connect", fake_connect)

    with TestClient(app) as client:
        with client.websocket_connect("/ws/terminal") as websocket:
            websocket.send_json({
                "action": "connect",
                "host": "192.0.2.1",
                "port": 22,
                "username": "test",
                "password": "test",
            })
            assert websocket.receive_json()["status"] == "connected"
            websocket.send_json({
                "action": "resize",
                "host": "192.0.2.1",
                "port": 22,
                "cols": 132,
                "rows": 42,
            })

    assert process.terminal_sizes == [(132, 42)]


def test_interrupt_is_sent_to_every_connected_session(monkeypatch):
    processes = {}

    async def fake_connect(host, *_args, **_kwargs):
        process = FakeProcess()
        processes[host] = process
        return FakeConnection(process)

    monkeypatch.setattr(terminal.asyncssh, "connect", fake_connect)

    with TestClient(app) as client:
        with client.websocket_connect("/ws/terminal") as websocket:
            for host in ("192.0.2.1", "192.0.2.2"):
                websocket.send_json({
                    "action": "connect",
                    "host": host,
                    "port": 22,
                    "username": "test",
                    "password": "test",
                })
                assert websocket.receive_json()["status"] == "connected"

            websocket.send_json({"action": "interrupt"})

    assert all(process.stdin.writes == ["\x03"] for process in processes.values())


def test_input_all_is_sent_to_every_connected_session(monkeypatch):
    processes = {}

    async def fake_connect(host, *_args, **_kwargs):
        process = FakeProcess()
        processes[host] = process
        return FakeConnection(process)

    monkeypatch.setattr(terminal.asyncssh, "connect", fake_connect)

    with TestClient(app) as client:
        with client.websocket_connect("/ws/terminal") as websocket:
            for host in ("192.0.2.1", "192.0.2.2"):
                websocket.send_json({
                    "action": "connect",
                    "host": host,
                    "port": 22,
                    "username": "test",
                    "password": "test",
                })
                assert websocket.receive_json()["status"] == "connected"

            websocket.send_json({"action": "input_all", "data": "nano\x18\r"})

    assert all(process.stdin.writes == ["nano\x18\r"] for process in processes.values())


def test_disconnect_closes_only_the_requested_session(monkeypatch):
    connections = {}

    async def fake_connect(host, *_args, **_kwargs):
        process = FakeProcess()
        connection = FakeConnection(process)
        connections[host] = connection
        return connection

    monkeypatch.setattr(terminal.asyncssh, "connect", fake_connect)

    with TestClient(app) as client:
        with client.websocket_connect("/ws/terminal") as websocket:
            for host in ("192.0.2.1", "192.0.2.2"):
                websocket.send_json({
                    "action": "connect",
                    "host": host,
                    "port": 22,
                    "username": "test",
                    "password": "test",
                })
                assert websocket.receive_json()["status"] == "connected"

            websocket.send_json({
                "action": "disconnect",
                "host": "192.0.2.1",
                "port": 22,
            })
            assert websocket.receive_json() == {
                "type": "status",
                "host": "192.0.2.1",
                "port": 22,
                "status": "disconnected",
            }

            websocket.send_json({
                "action": "command",
                "target": "all",
                "command": "whoami",
            })
            assert websocket.receive_json()["status"] == "connected"

            assert connections["192.0.2.1"].process.closed
            assert connections["192.0.2.1"].closed
            assert not connections["192.0.2.2"].process.closed
            assert connections["192.0.2.1"].process.stdin.writes == []
            assert connections["192.0.2.2"].process.stdin.writes == ["whoami\r"]
