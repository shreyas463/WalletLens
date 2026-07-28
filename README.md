# WalletLens
Communicates that the application helps users clearly see what is happening with their money.

## Project Goal

Build a simple, free alternative to Rocket Money that gives users access to its most useful paid-style features without trying to create a full production-grade financial platform.

The application does not need to improve on Rocket Money or include every feature. It only needs to provide the main functionality in a clean and usable way.

## Core Features

### 1. User accounts

* Sign up and sign in
* Secure password storage
* Basic profile settings
* Ability to disconnect accounts and delete user data

### 2. Connect bank accounts and credit cards

Use a service such as Plaid to let users connect:

* Current accounts
* Savings accounts
* Credit cards

The application should use read-only access. It should not allow users to transfer money or make payments.

### 3. Account dashboard

Display:

* Connected accounts
* Current balances
* Credit-card balances
* Recent transactions
* Total money available
* Total credit-card debt

### 4. Transaction tracking

Users should be able to:

* View transactions from connected accounts
* Search transactions
* Filter by date, account or category
* Categorise transactions
* Correct incorrect categories
* View monthly spending totals

### 5. Subscription detection

The application should detect repeating transactions and identify likely subscriptions, such as:

* Netflix
* Spotify
* Gym memberships
* Cloud-storage services
* Software subscriptions
* Phone and internet bills

For each subscription, show:

* Merchant name
* Expected payment amount
* Monthly or annual frequency
* Previous payment date
* Estimated next payment date
* Estimated annual cost

Users should also be able to mark a transaction as a subscription manually.

### 6. Upcoming payments

Create a simple list or calendar showing:

* Upcoming subscriptions
* Credit-card payments
* Recurring bills
* Expected payment dates
* Estimated payment amounts

### 7. Payday detection

The application should identify recurring income transactions, such as salary payments.

Display:

* Previous payday
* Expected next payday
* Typical payment amount
* Number of days until the next payment

Users should be able to correct the detected payday or enter it manually.

### 8. Basic notifications

Useful alerts could include:

* New subscription detected
* Subscription payment coming soon
* Bill due soon
* Expected payday approaching
* Unusually large transaction
* Subscription amount increased

## Features to Skip

To keep the project manageable, do not include:

* Bill negotiation
* Automatic subscription cancellation
* Credit scores
* Investment tracking
* Money transfers
* Loans
* Insurance products
* Financial advisers
* Tax filing
* Advanced artificial-intelligence features

## Recommended Technology Stack

### Mobile application

* React Native
* Expo
* TypeScript

### Backend

* Spring Boot
* Java
* REST APIs

### Database

* PostgreSQL

### Financial account connection

* Plaid

### Authentication

* Spring Security
* JSON Web Tokens
* BCrypt password hashing

### Deployment

For a portfolio or demonstration version:

* Docker
* Railway, Render or AWS
* GitHub Actions for basic deployment automation

## Suggested Application Flow

1. The user creates an account.
2. The user connects a bank account or credit card through Plaid.
3. The application imports accounts and transactions.
4. The backend detects recurring expenses and recurring income.
5. The dashboard displays balances, subscriptions, upcoming payments and the next expected payday.
6. The user can correct categories and recurring-payment predictions.

## Final Product Concept

A free personal-finance application that connects to users’ bank accounts and credit cards, identifies subscriptions, displays upcoming bills and estimates their next payday.

The main value proposition is:

**See your accounts, subscriptions, upcoming payments and next payday in one place—for free.**
