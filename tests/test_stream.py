import io
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from backend import core, cloud, universe

class FakeResponse(io.BytesIO):
    headers = {"Content-Type": "text/event-stream"}

class StreamingTests(unittest.TestCase):
    def test_sse_visible_content(self):
        chunks = b'data: {"choices":[{"delta":{"reasoning_content":"private","content":"Hi"}}]}\n\ndata: {"choices":[{"delta":{"content":"!"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'
        with patch.object(cloud, "build_opener") as opener:
            opener.return_value.open.return_value = FakeResponse(chunks)
            events = []
            self.assertEqual(cloud._stream_remote("test", {}, events.append), "Hi!")
            self.assertEqual([e["text"] for e in events], ["Hi","!"])

    def test_stream_persistence_and_consent(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "test.sqlite3"
            core.initialize(db)
            chat = universe.new_conversation(db)
            def generate(role, messages, path, emit):
                emit({"type":"delta","text":"Hello"})
                return {"text":"Hello","model":"test"}
            with patch.object(cloud, "_generate", side_effect=generate):
                events = []
                with self.assertRaises(ValueError):
                    cloud.stream("chat","hi",False,events.append,chat["id"],db)
                cloud.stream("chat","hi",True,events.append,chat["id"],db)
                self.assertEqual([m["role"] for m in universe.messages(chat["id"],db)], ["user","assistant"])
                self.assertEqual(events[-1]["type"],"done")
                self.assertEqual([e["stage"] for e in events if e["type"]=="phase"], ["request","receiving","saving"])
