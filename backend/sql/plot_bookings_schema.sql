-- Atomic Plot Booking & 15-Minute Concurrency Lock Schema
-- Supports multi-endpoint booking (bus-ticket style) with Razorpay & cancellation fees

CREATE TABLE IF NOT EXISTS plot_inventory (
  project_id      VARCHAR(64)  NOT NULL,
  plot_id         VARCHAR(32)  NOT NULL,
  plot_no         INT          NOT NULL,
  advance_amount  INT          NOT NULL DEFAULT 25000,
  status          ENUM('available','hold','booked','reserved','sold') NOT NULL DEFAULT 'available',
  hold_token      VARCHAR(96)  NULL,
  hold_by_session VARCHAR(96)  NULL,
  hold_expires_at DATETIME     NULL,
  booking_id      VARCHAR(64)  NULL,
  version         INT          NOT NULL DEFAULT 1,
  updated_at      TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id, plot_id),
  KEY idx_hold_expiry (project_id, status, hold_expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS plot_bookings (
  booking_id            VARCHAR(64)  NOT NULL PRIMARY KEY,
  project_id            VARCHAR(64)  NOT NULL,
  plot_id               VARCHAR(32)  NOT NULL,
  plot_no               INT          NOT NULL,
  session_id            VARCHAR(96)  NOT NULL,
  buyer_name            VARCHAR(160) NOT NULL,
  buyer_phone           VARCHAR(32)  NOT NULL,
  buyer_email           VARCHAR(160) NOT NULL,
  advance_amount        INT          NOT NULL,
  payment_method        VARCHAR(32)  NOT NULL,
  razorpay_order_id     VARCHAR(96)  NOT NULL,
  razorpay_payment_id   VARCHAR(96)  NOT NULL,
  razorpay_signature    VARCHAR(160) NOT NULL,
  gateway_fee_pct       DECIMAL(5,2) NOT NULL DEFAULT 0.00,
  gateway_fee_amount    INT          NOT NULL DEFAULT 0,
  gst_amount            INT          NOT NULL DEFAULT 0,
  service_charge_amount INT          NOT NULL DEFAULT 0,
  refund_amount         INT          NOT NULL DEFAULT 0,
  refund_id             VARCHAR(96)  NULL,
  status                ENUM('confirmed','cancelled') NOT NULL DEFAULT 'confirmed',
  created_at            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  cancelled_at          DATETIME     NULL,
  KEY idx_project_session (project_id, session_id),
  KEY idx_project_plot (project_id, plot_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Initial seed for Survey No. 105/7C (6 sold, 5 booked, 13 available)
INSERT IGNORE INTO plot_inventory (project_id, plot_id, plot_no, advance_amount, status) VALUES
('survey-105-7c','P1', 1, 50000,'sold'),
('survey-105-7c','P2', 2, 25000,'sold'),
('survey-105-7c','P3', 3, 25000,'available'),
('survey-105-7c','P4', 4, 25000,'booked'),
('survey-105-7c','P5', 5, 25000,'available'),
('survey-105-7c','P6', 6, 25000,'available'),
('survey-105-7c','P7', 7, 25000,'sold'),
('survey-105-7c','P8', 8, 50000,'available'),
('survey-105-7c','P9', 9, 50000,'booked'),
('survey-105-7c','P10',10,50000,'available'),
('survey-105-7c','P11',11,50000,'booked'),
('survey-105-7c','P12',12,25000,'available'),
('survey-105-7c','P13',13,50000,'available'),
('survey-105-7c','P14',14,25000,'available'),
('survey-105-7c','P15',15,50000,'sold'),
('survey-105-7c','P16',16,50000,'available'),
('survey-105-7c','P17',17,25000,'available'),
('survey-105-7c','P18',18,25000,'booked'),
('survey-105-7c','P19',19,25000,'available'),
('survey-105-7c','P20',20,25000,'sold'),
('survey-105-7c','P21',21,25000,'sold'),
('survey-105-7c','P22',22,25000,'available'),
('survey-105-7c','P23',23,25000,'available'),
('survey-105-7c','P24',24,50000,'booked');
