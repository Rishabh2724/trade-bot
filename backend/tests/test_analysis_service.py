import app.services.analysis_service as analysis_service


def test_analysis_is_shared_for_symbol_and_timeframe(monkeypatch):
    analysis_service.clear_analysis_cache()
    calls = []

    def calculate(**kwargs):
        calls.append(kwargs)
        return {"value": len(calls)}

    monkeypatch.setattr(analysis_service, "get_market_analysis", calculate)

    first = analysis_service.analyze_market(" btcusdt ", "15m", limit=500)
    second = analysis_service.analyze_market("BTCUSDT", "15m", limit=1000)

    assert first == {"value": 1}
    assert second == first
    assert len(calls) == 1
    assert calls[0] == {
        "symbol": "BTCUSDT",
        "timeframe": "15m",
        "limit": 500,
    }


def test_analysis_cache_expires_after_ten_minutes(monkeypatch):
    analysis_service.clear_analysis_cache()
    calls = []
    current_time = [100.0]

    monkeypatch.setattr(analysis_service.time, "monotonic", lambda: current_time[0])
    monkeypatch.setattr(
        analysis_service,
        "get_market_analysis",
        lambda **kwargs: calls.append(kwargs) or {"value": len(calls)},
    )

    assert analysis_service.analyze_market("BTCUSDT", "1h") == {"value": 1}
    current_time[0] += analysis_service.ANALYSIS_CACHE_TTL_SECONDS
    assert analysis_service.analyze_market("BTCUSDT", "1h") == {"value": 2}
    assert len(calls) == 2


def test_different_timeframes_have_different_cached_results(monkeypatch):
    analysis_service.clear_analysis_cache()
    calls = []

    monkeypatch.setattr(
        analysis_service,
        "get_market_analysis",
        lambda **kwargs: calls.append(kwargs) or {"timeframe": kwargs["timeframe"]},
    )

    one_hour = analysis_service.analyze_market("BTCUSDT", "1h")
    fifteen_minutes = analysis_service.analyze_market("BTCUSDT", "15m")

    assert one_hour == {"timeframe": "1h"}
    assert fifteen_minutes == {"timeframe": "15m"}
    assert len(calls) == 2
