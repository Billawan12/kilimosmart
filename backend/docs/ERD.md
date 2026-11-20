# KilimoSmart ERD

```mermaid
erDiagram
  advisory_messages {
    INTEGER message_id PK
    TEXT kind
    INTEGER task_id FK
    INTEGER question_id FK
    INTEGER farmer_id FK
    TEXT phone_number
    TEXT body
    TEXT provider
    TEXT provider_ref
    TEXT status
    TEXT created_at
  }
  alert_acknowledgements {
    INTEGER event_id PK
    INTEGER farmer_id FK
    TEXT acknowledged_at
    TEXT outcome
  }
  alert_events {
    INTEGER event_id PK
    INTEGER reading_id FK
    INTEGER rule_id FK
    INTEGER farmer_id FK
    TEXT created_at
  }
  alert_rules {
    INTEGER rule_id PK
    INTEGER crop_id FK
    TEXT metric
    TEXT operator
    REAL threshold
    TEXT severity
    INTEGER template_id FK
    INTEGER is_active
    TEXT source_note
    TEXT reviewed_by
    TEXT reviewed_at
  }
  alert_templates {
    INTEGER template_id PK
    TEXT template_key
    TEXT locale
    TEXT body
    TEXT review_status
    TEXT reviewed_by
    TEXT reviewed_at
  }
  audit_log {
    INTEGER audit_id PK
    TEXT created_at
    TEXT level
    TEXT action
    TEXT detail
  }
  buyer_inquiries {
    INTEGER inquiry_id PK
    INTEGER listing_id FK
    INTEGER buyer_user_id FK
    REAL volume_kg
    TEXT message
    TEXT status
    TEXT created_at
  }
  buyer_requests {
    INTEGER request_id PK
    INTEGER buyer_user_id FK
    INTEGER crop_id FK
    INTEGER region_id FK
    REAL volume_kg
    REAL max_price_ssp_per_kg
    TEXT needed_by
    TEXT note
    TEXT status
    TEXT created_at
  }
  buyer_watches {
    INTEGER watch_id PK
    INTEGER buyer_user_id FK
    INTEGER crop_id FK
    INTEGER region_id FK
    REAL min_volume_kg
    TEXT last_notified_at
    TEXT created_at
  }
  call_tasks {
    INTEGER call_id PK
    INTEGER cooperative_id FK
    INTEGER farmer_id FK
    INTEGER event_id FK
    TEXT script
    TEXT status
    TEXT created_at
    TEXT done_at
    INTEGER done_by_user_id FK
  }
  cooperatives {
    INTEGER cooperative_id PK
    TEXT name
    INTEGER region_id FK
  }
  crop_stages {
    INTEGER stage_id PK
    INTEGER crop_id FK
    TEXT stage_name
    INTEGER from_day
    INTEGER to_day
    TEXT source_note
  }
  crops {
    INTEGER crop_id PK
    TEXT crop_code
    TEXT crop_name
  }
  email_verifications {
    INTEGER verification_id PK
    INTEGER user_id FK
    TEXT token_hash
    TEXT expires_at
    TEXT verified_at
    TEXT created_at
  }
  farmer_questions {
    INTEGER question_id PK
    INTEGER cooperative_id FK
    INTEGER farmer_id FK
    TEXT question
    TEXT answer
    TEXT status
    TEXT reply_status
    TEXT created_at
    TEXT answered_at
  }
  farmers {
    INTEGER farmer_id PK
    INTEGER cooperative_id FK
    TEXT full_name
    TEXT phone_number
    TEXT preferred_language
    INTEGER created_by_user_id FK
    TEXT contact_channel
    TEXT consent_at
    TEXT consent_source
    INTEGER weekly_prices
  }
  field_reports {
    INTEGER report_id PK
    INTEGER cooperative_id FK
    INTEGER farmer_id FK
    TEXT soil_state
    REAL moisture_percentage
    TEXT source
    INTEGER reported_by_user_id FK
    TEXT note
    TEXT recorded_at
    TEXT created_at
  }
  geographic_regions {
    INTEGER region_id PK
    TEXT state_name
    TEXT county_name
  }
  ingest_rejections {
    INTEGER rejection_id PK
    TEXT raw_body
    TEXT reason
    TEXT created_at
  }
  inquiry_decisions {
    INTEGER inquiry_id PK
    TEXT decision
    TEXT reason
    INTEGER decided_by_user_id FK
    TEXT decided_at
  }
  lot_items {
    INTEGER lot_id PK
    INTEGER listing_id PK
  }
  lots {
    INTEGER lot_id PK
    INTEGER cooperative_id FK
    INTEGER crop_id FK
    TEXT title
    TEXT status
    INTEGER created_by_user_id FK
    TEXT created_at
  }
  market_listings {
    INTEGER listing_id PK
    INTEGER cooperative_id FK
    INTEGER farmer_id FK
    INTEGER crop_id FK
    REAL volume_kg
    REAL asking_price_ssp_per_kg
    TEXT status
    INTEGER created_by_user_id FK
    TEXT created_at
  }
  node_farmers {
    INTEGER node_id PK
    INTEGER farmer_id PK
  }
  outbound_texts {
    INTEGER text_id PK
    TEXT kind
    INTEGER cooperative_id FK
    INTEGER farmer_id FK
    INTEGER request_id FK
    TEXT phone_number
    TEXT body
    TEXT provider
    TEXT provider_ref
    TEXT status
    INTEGER sent_by_user_id
    REAL cost_amount
    TEXT cost_currency
    TEXT created_at
  }
  plantings {
    INTEGER planting_id PK
    INTEGER farmer_id FK
    INTEGER crop_id FK
    TEXT planted_on
  }
  reservations {
    INTEGER reservation_id PK
    INTEGER lot_id FK
    INTEGER buyer_user_id FK
    REAL volume_kg
    TEXT status
    TEXT expires_at
    INTEGER decided_by_user_id FK
    TEXT decided_at
    TEXT created_at
  }
  review_answers {
    INTEGER review_id PK
    TEXT item_key PK
    INTEGER score
    TEXT comment
  }
  review_sessions {
    INTEGER review_id PK
    TEXT reviewer_name
    TEXT reviewer_role
    TEXT organisation
    TEXT overall_comment
    INTEGER recorded_by_user_id FK
    TEXT created_at
  }
  rule_stage_overrides {
    INTEGER rule_id PK
    INTEGER stage_id PK
    REAL threshold
  }
  season_tasks {
    INTEGER task_id PK
    INTEGER cooperative_id FK
    INTEGER crop_id FK
    TEXT title
    TEXT message
    TEXT due_date
    TEXT status
    TEXT sent_at
    TEXT created_at
  }
  sensor_nodes {
    INTEGER node_id PK
    TEXT device_uid
    TEXT node_key_hash
    INTEGER farmer_id FK
    INTEGER crop_id FK
    TEXT status
    TEXT site_name
  }
  sms_messages {
    INTEGER sms_id PK
    INTEGER event_id FK
    TEXT phone_number
    TEXT body
    TEXT provider
    TEXT provider_ref
    TEXT status
    TEXT created_at
    TEXT delivery_status
    TEXT delivered_at
    REAL cost_amount
    TEXT cost_currency
  }
  sms_optouts {
    INTEGER farmer_id PK
    TEXT opted_out_at
  }
  telemetry_readings {
    INTEGER reading_id PK
    INTEGER node_id FK
    REAL soil_moisture_percentage
    REAL ambient_temperature_c
    REAL agronomic_index
    TEXT recorded_at
    TEXT ingested_at
  }
  users {
    INTEGER user_id PK
    TEXT email
    TEXT password_hash
    TEXT full_name
    TEXT role
    INTEGER cooperative_id FK
    INTEGER is_active
  }
  alert_events ||--o{ alert_acknowledgements : "event_id"
  alert_events ||--o{ call_tasks : "event_id"
  alert_events ||--o{ sms_messages : "event_id"
  alert_rules ||--o{ alert_events : "rule_id"
  alert_rules ||--o{ rule_stage_overrides : "rule_id"
  alert_templates ||--o{ alert_rules : "template_id"
  buyer_inquiries ||--o{ inquiry_decisions : "inquiry_id"
  buyer_requests ||--o{ outbound_texts : "request_id"
  cooperatives ||--o{ call_tasks : "cooperative_id"
  cooperatives ||--o{ farmer_questions : "cooperative_id"
  cooperatives ||--o{ farmers : "cooperative_id"
  cooperatives ||--o{ field_reports : "cooperative_id"
  cooperatives ||--o{ lots : "cooperative_id"
  cooperatives ||--o{ market_listings : "cooperative_id"
  cooperatives ||--o{ outbound_texts : "cooperative_id"
  cooperatives ||--o{ season_tasks : "cooperative_id"
  cooperatives ||--o{ users : "cooperative_id"
  crop_stages ||--o{ rule_stage_overrides : "stage_id"
  crops ||--o{ alert_rules : "crop_id"
  crops ||--o{ buyer_requests : "crop_id"
  crops ||--o{ buyer_watches : "crop_id"
  crops ||--o{ crop_stages : "crop_id"
  crops ||--o{ lots : "crop_id"
  crops ||--o{ market_listings : "crop_id"
  crops ||--o{ plantings : "crop_id"
  crops ||--o{ season_tasks : "crop_id"
  crops ||--o{ sensor_nodes : "crop_id"
  farmer_questions ||--o{ advisory_messages : "question_id"
  farmers ||--o{ advisory_messages : "farmer_id"
  farmers ||--o{ alert_acknowledgements : "farmer_id"
  farmers ||--o{ alert_events : "farmer_id"
  farmers ||--o{ call_tasks : "farmer_id"
  farmers ||--o{ farmer_questions : "farmer_id"
  farmers ||--o{ field_reports : "farmer_id"
  farmers ||--o{ market_listings : "farmer_id"
  farmers ||--o{ node_farmers : "farmer_id"
  farmers ||--o{ outbound_texts : "farmer_id"
  farmers ||--o{ plantings : "farmer_id"
  farmers ||--o{ sensor_nodes : "farmer_id"
  farmers ||--o{ sms_optouts : "farmer_id"
  geographic_regions ||--o{ buyer_requests : "region_id"
  geographic_regions ||--o{ buyer_watches : "region_id"
  geographic_regions ||--o{ cooperatives : "region_id"
  lots ||--o{ lot_items : "lot_id"
  lots ||--o{ reservations : "lot_id"
  market_listings ||--o{ buyer_inquiries : "listing_id"
  market_listings ||--o{ lot_items : "listing_id"
  review_sessions ||--o{ review_answers : "review_id"
  season_tasks ||--o{ advisory_messages : "task_id"
  sensor_nodes ||--o{ node_farmers : "node_id"
  sensor_nodes ||--o{ telemetry_readings : "node_id"
  telemetry_readings ||--o{ alert_events : "reading_id"
  users ||--o{ buyer_inquiries : "buyer_user_id"
  users ||--o{ buyer_requests : "buyer_user_id"
  users ||--o{ buyer_watches : "buyer_user_id"
  users ||--o{ call_tasks : "done_by_user_id"
  users ||--o{ email_verifications : "user_id"
  users ||--o{ farmers : "created_by_user_id"
  users ||--o{ field_reports : "reported_by_user_id"
  users ||--o{ inquiry_decisions : "decided_by_user_id"
  users ||--o{ lots : "created_by_user_id"
  users ||--o{ market_listings : "created_by_user_id"
  users ||--o{ reservations : "buyer_user_id"
  users ||--o{ reservations : "decided_by_user_id"
  users ||--o{ review_sessions : "recorded_by_user_id"
```
