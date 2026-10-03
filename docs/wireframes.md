# Wireframes and design tokens (Logbook 1: interface design)

Low-fidelity layouts for each screen. The built screens in `frontend/src/pages` follow these.

## Design tokens

| Token | Value | Use |
|---|---|---|
| ink | `#1A1B3A` | Body text, dark panels, sidebar |
| ground | `#F3F6F5` | Page background |
| river (teal) | `#0E7490` | Buttons and links |
| terracotta | `#8B3A1F` | Brand accent in headings. Never used for alerts |
| critical / warn / ok | `#A63D2F` / `#7A5200` / `#2D6B45` | Alert states, always shown with a word as well as a colour |
| Headings | Fraunces | Page titles |
| Body and tables | Inter, 14px minimum | Everything else |

Rules: body text at 14px or larger, text contrast at least 4.5:1, status never shown by colour alone, every form field has a visible label and an inline error.

## Landing page (`/`)

```
+------------------------------------------------------------+
| (leaf) KilimoSmart            How it works  Our approach [Sign in] |
+------------------------------------------------------------+
| Better farm decisions.            +-----------+            |
| One message at a time.            | SMS  10:42|            |
| [Sign in]  See how it works       | Soil moist|            |
| 2 counties | 0 smartphones | 160  | ure low...|            |
+------------------------------------------------------------+
| From a field reading to a farmer's phone                    |
| [1 Simulator] [2 Rules] [3 SMS] [4 Listings]                |
+------------------------------------------------------------+
| Simulated data. Real constraints.   [Simulated] [Real]      |
+------------------------------------------------------------+
| footer: project credits                         Sign in     |
+------------------------------------------------------------+
```

## Sign in (`/login`)

```
+--------------------------+---------------------------+
| KilimoSmart              |  Back to home             |
| Soil alerts by SMS.      |  Sign in                  |
| Pooled harvests.         |  Email    [____________]  |
| [moisture trace graphic] |  Password [________][Show]|
| "Simulated reading"      |  [ Sign in ]              |
+--------------------------+---------------------------+
```

## App shell (`/app/...`)

```
+-----------+------------------------------------------+
| KilimoSmart| Page title                    [action]   |
| Juba Coop  | One line saying what the page is for     |
|            | [Sample data notice]                      |
| Overview * | +--------------------------------------+ |
| Farmers    | | table or form panel                  | |
| Field nodes| |                                      | |
| Alert rules| +--------------------------------------+ |
| Listings   |                                          |
| SMS log    |                                          |
|------------|                                          |
| Name, role |                                          |
| [Sign out] |                                          |
+-----------+------------------------------------------+
Small screens: sidebar collapses behind a Menu button.
```

## Operator overview

```
Overview
[ Farmers 20 | Nodes active 3 of 4 | SMS last day 3 | Listings 3 ]
Recent alerts   : When | Farmer phone | Message | Status
Field node status: Node | Crop | Soil moisture | Status | Last reading
```

## Farmers (form opens above the table)

```
Farmers                                  [Register farmer]
+ Full name [__________]  Phone [+211_________]  (hint)  +
+ [Save farmer]  status message                          +
Name | Phone | County | Field node
```

## Listings (operator) and Inventory (buyer)

```
Listings                                [Create listing]
Crop [v]  Volume kg [___]  Price SSP/kg [___]  [Save]
Crop | Volume (kg) | Price (SSP per kg) | Status

Inventory (buyer)
County [All v]  Crop [All v]   12,100 kg available in this view
Cooperative | County | Crop | Volume | Price | Status
Buyers never see farmer phone numbers.
```

## Other operator screens

Field nodes, Alert rules and SMS log are read-only tables in Weeks 1-2. Editing arrives with the API in Weeks 3-4.
