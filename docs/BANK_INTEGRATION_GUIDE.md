# EXTERNAL INTEGRATION BLUEPRINT: ASSET LEDGER & TRANSACTION RAILS
Document Reference: API-BANK-RAILS-2026

This API enables institutional banking networks to programmatically push asset verifications, sync brokerage holdings ledger fields, and reconcile cash positions directly into a customer's fiduciary trust portfolio.

## 1. Authentication Handshake
All endpoints require a signed, corporate JWT bearer token passed inside the standard HTTP Authorization header.
```http
Authorization: Bearer <INSTITUTIONAL_JWT_TOKEN>
X-Corporate-Partner-ID: partner_firm_uuid_01
```

## 2. Real-Time Portfolio Holding Sync
### `POST /api/v1/banking/positions/sync`
Updates or inserts current market balances, share metrics, and acquisition tax lots for a trust's financial holdings ledger.

#### Request Headers:
- `Content-Type: application/json`

#### Request Body Structure:
```json
{
  "trustId": "7a2d456b-394c-5278-4d61-507173547677",
  "assetClass": "BROKERAGE",
  "tickerSymbol": "VT",
  "holdingName": "Vanguard Total World Stock ETF",
  "currentShares": 1250.550000,
  "lastKnownUnitPrice": 115.4200,
  "pricingSource": "ALPACA_API",
  "initialTaxLots": [
    {
      "acquisitionDate": "2024-04-12T14:30:00Z",
      "sharesAcquired": 1250.550000,
      "costBasisPerShare": 102.1500
    }
  ]
}
```

#### Response Code: `200 OK`
```json
{
  "status": "ASSET_SYNCHRONIZED",
  "holdingId": "holding_portfolio_uuid_9921",
  "portfolioMarketValue": 144338.48,
  "unrealizedGainLoss": 16594.80
}
```

## 3. System Validation Rejections
If an incoming portfolio balance update pushes single holdings past concentration risk limits (violating the Uniform Prudent Investor Act checks), the engine handles the transaction but passes critical alert flags down to regional system log aggregators.
```json
{
  "status": "ASSET_SYNCHRONIZED",
  "holdingId": "holding_portfolio_uuid_9921",
  "warnings": "CONCENTRATION_WARN: Single equity asset exposure represents 42.15% of the total trust portfolio."
}
```
