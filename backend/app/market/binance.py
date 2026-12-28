import requests
import pandas as pd


BASE_URL = "https://api.binance.com"
COINBASE_BASE_URL = "https://api.exchange.coinbase.com"

COINBASE_GRANULARITIES = {
    "1m": 60,
    "5m": 300,
    "15m": 900,
    "1h": 3600,
    "6h": 21600,
    "1d": 86400,
}


def _coinbase_product(symbol: str) -> str:
    for quote in ("USDT", "USDC", "BUSD", "USD"):
        if symbol.endswith(quote):
            return f"{symbol[:-len(quote)]}-USD"

    raise ValueError(
        f"Coinbase fallback does not support pair {symbol}. "
        "Use a USDT, USDC, BUSD, or USD quoted pair."
    )


def _get_coinbase_ohlcv(
    symbol: str,
    interval: str,
    limit: int,
) -> pd.DataFrame:
    granularity = COINBASE_GRANULARITIES.get(interval)
    if granularity is None:
        raise RuntimeError(
            f"Coinbase fallback does not support interval {interval}. "
            "Use 1m, 5m, 15m, 1h, 6h, or 1d while Binance is unavailable."
        )

    response = requests.get(
        f"{COINBASE_BASE_URL}/products/{_coinbase_product(symbol)}/candles",
        # Coinbase returns at most 300 candles per request.
        params={"granularity": granularity},
        timeout=10,
    )
    response.raise_for_status()
    data = response.json()

    if not data:
        raise ValueError(f"No OHLCV data returned for {symbol}")

    # Coinbase returns [time, low, high, open, close, volume], newest first.
    frame = pd.DataFrame(
        data,
        columns=["timestamp", "low", "high", "open", "close", "volume"],
    ).sort_values("timestamp")

    frame["timestamp"] = pd.to_datetime(
        frame["timestamp"],
        unit="s",
        utc=True,
    )
    frame["close_time"] = frame["timestamp"] + pd.to_timedelta(
        granularity,
        unit="s",
    )

    for column in ["open", "high", "low", "close", "volume"]:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")

    frame["quote_volume"] = frame["close"] * frame["volume"]
    frame["trades"] = 0
    frame["taker_buy_base_volume"] = 0.0
    frame["taker_buy_quote_volume"] = 0.0
    frame["ignore"] = 0

    return frame[
        [
            "timestamp",
            "open",
            "high",
            "low",
            "close",
            "volume",
            "close_time",
            "quote_volume",
            "trades",
            "taker_buy_base_volume",
            "taker_buy_quote_volume",
            "ignore",
        ]
    ].reset_index(drop=True)


# ---------------------------------------
# Binance OHLCV
# ---------------------------------------

def get_ohlcv(
    symbol: str = "BTCUSDT",
    interval: str = "15m",
    limit: int = 500,
) -> pd.DataFrame:

    symbol = symbol.upper()

    params = {
        "symbol": symbol,
        "interval": interval,
        "limit": limit,
    }

    try:
        response = requests.get(
            f"{BASE_URL}/api/v3/klines",
            params=params,
            timeout=10,
        )

    except requests.RequestException as error:
        try:
            return _get_coinbase_ohlcv(symbol, interval, limit)
        except (requests.RequestException, ValueError, RuntimeError) as fallback_error:
            raise RuntimeError(
                f"Binance request failed ({error}); Coinbase fallback failed "
                f"({fallback_error})"
            ) from fallback_error

    # Binance returns HTTP 400 with a coded body for bad input
    # (e.g. -1121 "Invalid symbol", -1120 "Invalid interval").
    # Surface these as ValueError so the API layer maps them to 400
    # instead of treating them as an upstream (502) failure.
    if response.status_code == 400:
        try:
            error_body = response.json()
        except ValueError:
            error_body = {}

        message = error_body.get("msg", "Invalid request")

        raise ValueError(
            f"{message} (symbol={symbol}, interval={interval})"
        )

    try:
        response.raise_for_status()

    except requests.RequestException as error:
        try:
            return _get_coinbase_ohlcv(symbol, interval, limit)
        except (requests.RequestException, ValueError, RuntimeError) as fallback_error:
            raise RuntimeError(
                f"Binance request failed ({error}); Coinbase fallback failed "
                f"({fallback_error})"
            ) from fallback_error

    data = response.json()

    if not data:
        raise ValueError(
            f"No OHLCV data returned for {symbol}"
        )

    columns = [
        "timestamp",
        "open",
        "high",
        "low",
        "close",
        "volume",
        "close_time",
        "quote_volume",
        "trades",
        "taker_buy_base_volume",
        "taker_buy_quote_volume",
        "ignore",
    ]

    df = pd.DataFrame(
        data,
        columns=columns,
    )

    # -----------------------------------
    # Convert numeric columns
    # -----------------------------------

    numeric_columns = [
        "open",
        "high",
        "low",
        "close",
        "volume",
        "quote_volume",
        "taker_buy_base_volume",
        "taker_buy_quote_volume",
    ]

    for column in numeric_columns:
        df[column] = pd.to_numeric(
            df[column],
            errors="coerce",
        )

    # -----------------------------------
    # Timestamp
    # -----------------------------------

    df["timestamp"] = pd.to_datetime(
        df["timestamp"],
        unit="ms",
        utc=True,
    )

    df["close_time"] = pd.to_datetime(
        df["close_time"],
        unit="ms",
        utc=True,
    )

    return df