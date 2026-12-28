import pytest
import requests

from app.market import binance


def test_coinbase_fallback_converts_candles(monkeypatch):
    binance_response = requests.RequestException("timed out")
    coinbase_payload = [
        [1710003600, "90", "100", "95", "98", "12"],
        [1710000000, "80", "90", "85", "88", "10"],
    ]

    responses = iter(
        [
            binance_response,
            type(
                "Response",
                (),
                {
                    "json": lambda self: coinbase_payload,
                    "raise_for_status": lambda self: None,
                },
            )(),
        ]
    )

    def fake_get(*args, **kwargs):
        response = next(responses)
        if isinstance(response, Exception):
            raise response
        return response

    monkeypatch.setattr(binance.requests, "get", fake_get)

    frame = binance.get_ohlcv("BTCUSDT", "1h", 2)

    assert list(frame["close"]) == [88, 98]
    assert frame["timestamp"].dt.tz is not None


def test_coinbase_fallback_rejects_unsupported_interval(monkeypatch):
    def fake_get(*args, **kwargs):
        raise requests.Timeout("timed out")

    monkeypatch.setattr(binance.requests, "get", fake_get)

    with pytest.raises(RuntimeError, match="does not support interval 3m"):
        binance.get_ohlcv("BTCUSDT", "3m", 200)
