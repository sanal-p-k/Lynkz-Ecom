# MERN E-commerce Backend

A comprehensive backend API for a MERN stack e-commerce application, built with Node.js, Express, and MongoDB. This backend powers a full-featured online store with user authentication, product management, order processing, payment integration, and admin dashboard functionality.

## Features

- **User Authentication & Authorization**
  - JWT-based authentication
  - Role-based access control (user/admin)
  - Email verification
  - Password reset functionality
  - User profile management

- **Product Management**
  - CRUD operations for products
  - Product categories and filtering
  - Product variants and attributes
  - Product reviews and ratings
  - Image uploads

- **Order Processing**
  - Shopping cart functionality
  - Checkout process
  - Order history and tracking
  - Order status updates
  - Email notifications

- **Payment Integration**
  - Stripe payment processing
  - Secure payment intents
  - Webhook handling
  - Refund processing

- **Admin Dashboard**
  - Sales analytics and reporting
  - User management
  - Product inventory management
  - Order management
  - Store settings configuration

- **Store Settings**
  - General store information
  - Payment and shipping settings
  - Tax configuration
  - Email templates
  - Maintenance mode

## Prerequisites

- Node.js (v14 or higher)
- npm or yarn
- MongoDB (v4.4 or higher)
- Stripe account (for payment processing)
- SMTP email service (for transactional emails)

## Installation

1. **Clone the repository**
   ```bash
   git clone <repository-url>
   cd backend
   ```

2. **Install dependencies**
   ```bash
   npm install
   # or
   yarn
   ```

3. **Set up environment variables**
   Create a `.env` file in the root directory with the following variables:
   ```
   NODE_ENV=development
   PORT=5000
   
   # MongoDB
   MONGO_URI=your_mongodb_connection_string
   
   # JWT
   JWT_SECRET=your_jwt_secret
   JWT_EXPIRE=30d
   JWT_COOKIE_EXPIRE=30
   
   # Email
   EMAIL_HOST=your_smtp_host
   EMAIL_PORT=587
   EMAIL_USERNAME=your_email_username
   EMAIL_PASSWORD=your_email_password
   EMAIL_FROM=your_email_address
   
   # Frontend URL (for CORS and email links)
   FRONTEND_URL=http://localhost:3000
   
   # Stripe
   STRIPE_SECRET_KEY=your_stripe_secret_key
   STRIPE_WEBHOOK_SECRET=your_stripe_webhook_secret
   
   # File Upload
   MAX_FILE_UPLOAD=1000000
   FILE_UPLOAD_PATH=./public/uploads
   ```

4. **Start the development server**
   ```bash
   # Development
   npm run dev
   
   # Production
   npm start
   ```

## API Documentation

### Authentication
- `POST /api/auth/register` - Register a new user
- `POST /api/auth/login` - User login
- `GET /api/auth/me` - Get current user profile
- `PUT /api/auth/updatedetails` - Update user details
- `PUT /api/auth/updatepassword` - Update password
- `POST /api/auth/forgotpassword` - Forgot password
- `PUT /api/auth/resetpassword/:resettoken` - Reset password
- `POST /api/auth/verify-email` - Send verification email
- `GET /api/auth/verify-email/:verificationToken` - Verify email

### Products
- `GET /api/products` - Get all products
- `GET /api/products/:id` - Get single product
- `POST /api/products` - Create product (admin)
- `PUT /api/products/:id` - Update product (admin)
- `DELETE /api/products/:id` - Delete product (admin)
- `POST /api/products/:id/photo` - Upload product photo (admin)

### Reviews
- `GET /api/products/:productId/reviews` - Get product reviews
- `POST /api/products/:productId/reviews` - Add review
- `PUT /api/reviews/:id` - Update review
- `DELETE /api/reviews/:id` - Delete review

### Orders
- `GET /api/orders` - Get all orders (admin)
- `GET /api/orders/myorders` - Get user's orders
- `GET /api/orders/:id` - Get order by ID
- `POST /api/orders` - Create new order
- `PUT /api/orders/:id/pay` - Update order to paid
- `PUT /api/orders/:id/deliver` - Update order to delivered (admin)

### Payments
- `POST /api/payments/create-payment-intent` - Create payment intent
- `POST /api/payments/webhook` - Stripe webhook handler
- `POST /api/payments/setup-intent` - Create setup intent for saving payment methods
- `GET /api/payments/methods` - Get user's payment methods

### Admin
- `GET /api/admin/dashboard-stats` - Get dashboard statistics
- `GET /api/admin/users` - Get all users (admin)
- `GET /api/admin/orders` - Get all orders (admin)
- `GET /api/admin/products` - Get all products (admin)
- `GET /api/admin/reviews` - Get all reviews (admin)
- `PUT /api/admin/reviews/:id/status` - Update review status (admin)
- `GET /api/admin/analytics/sales` - Get sales analytics

### Store Settings
- `GET /api/settings` - Get store settings
- `PUT /api/settings` - Update store settings (admin)
- `POST /api/settings/logo` - Upload store logo (admin)
- `POST /api/settings/favicon` - Upload favicon (admin)
- `PUT /api/settings/maintenance` - Toggle maintenance mode (admin)
- `GET /api/settings/currencies` - Get available currencies
- `GET /api/settings/timezones` - Get available timezones

## Error Handling

The API uses standard HTTP status codes to indicate success or failure:

- `200 OK` - Request successful
- `201 Created` - Resource created successfully
- `400 Bad Request` - Invalid request data
- `401 Unauthorized` - Authentication required
- `403 Forbidden` - Insufficient permissions
- `404 Not Found` - Resource not found
- `500 Internal Server Error` - Server error

Error responses include a JSON object with an `error` property containing the error message.

## Deployment

### Production

1. Set `NODE_ENV` to `production`
2. Update all environment variables with production values
3. Ensure MongoDB connection string points to production database
4. Install production dependencies:
   ```bash
   npm install --production
   ```
5. Start the server:
   ```bash
   npm start
   ```

### Docker

A `Dockerfile` is included for containerized deployment:

```bash
# Build the image
docker build -t ecommerce-backend .

# Run the container
docker run -p 5000:5000 --env-file .env ecommerce-backend
```

## Testing

To run tests:

```bash
npm test
```

## Security

- All API routes are protected with JWT authentication
- Role-based access control for admin operations
- Password hashing with bcrypt
- Input validation and sanitization
- Rate limiting for authentication routes
- Helmet for secure HTTP headers
- CORS enabled for specified origins
- XSS protection
- Parameter pollution protection
- NoSQL injection prevention

## Contributing

1. Fork the repository
2. Create a new branch
3. Make your changes
4. Run tests
5. Submit a pull request

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Support

For support, please open an issue in the GitHub repository or contact the development team.
