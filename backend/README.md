# Backend Folder Structure

This backend follows a modular, scalable architecture designed for Node.js/TypeScript applications.

## Directory Structure

```
backend/
├── src/                      # Source code
│   ├── config/              # Configuration files (database, environment, etc.)
│   ├── controllers/         # Request handlers
│   ├── models/              # Database models/schemas
│   ├── routes/              # API route definitions
│   ├── services/            # Business logic layer
│   ├── middleware/          # Custom middleware (auth, validation, etc.)
│   ├── utils/               # Utility functions and helpers
│   ├── types/               # TypeScript type definitions
│   └── validators/          # Input validation schemas
│
├── tests/                    # Test files
│   ├── unit/                # Unit tests
│   ├── integration/         # Integration tests
│   └── e2e/                 # End-to-end tests
│
├── database/                 # Database related files
│   ├── migrations/          # Database migration files
│   └── seeds/               # Database seed files
│
├── logs/                     # Application logs
├── uploads/                  # User uploaded files
└── scripts/                  # Utility scripts (setup, deployment, etc.)
```

## Purpose of Each Directory

### src/config
Configuration files for database connections, environment variables, API keys, and other application settings.

### src/controllers
Handle incoming HTTP requests, validate input, call appropriate services, and return responses.

### src/models
Define data models and schemas for database entities.

### src/routes
Define API endpoints and map them to controllers.

### src/services
Contain business logic, interact with models, and handle complex operations.

### src/middleware
Custom middleware for authentication, authorization, error handling, logging, etc.

### src/utils
Reusable utility functions and helper methods.

### src/types
TypeScript type definitions and interfaces.

### src/validators
Input validation schemas using libraries like Zod, Joi, or express-validator.

### tests
Organized test suites for different testing levels.

### database
Database migrations and seed data for development/testing.

### logs
Application log files (should be in .gitignore).

### uploads
User-uploaded files (should be in .gitignore).

### scripts
Utility scripts for deployment, data migration, setup, etc.

## API Documentation

See [API.md](../docs/API.md) for the full REST API specification (endpoints, request/response schemas, auth, and error codes).

## Next Steps

1. Initialize package.json with backend dependencies
2. Set up TypeScript configuration
3. Create environment configuration files
4. Implement database connection
5. Create API routes and controllers
6. Add authentication and authorization middleware
7. Set up logging and error handling
8. Write tests
