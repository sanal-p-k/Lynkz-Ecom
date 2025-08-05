const ErrorResponse = require('../utils/errorResponse');
const asyncHandler = require('./async');

class AdvancedResults {
  constructor(model, populate) {
    this.model = model;
    this.populate = populate;
    this.query = null;
    this.reqQuery = null;
  }

  // Filtering
  filter() {
    // 1) Filtering
    const queryObj = { ...this.reqQuery };
    const removeFields = ['select', 'sort', 'page', 'limit', 'search'];
    removeFields.forEach(param => delete queryObj[param]);

    // 2) Advanced filtering
    let queryStr = JSON.stringify(queryObj);
    queryStr = queryStr.replace(/\b(gt|gte|lt|lte|in)\b/g, match => `$${match}`);

    this.query = this.model.find(JSON.parse(queryStr));
    return this;
  }

  // Search
  search() {
    if (this.reqQuery.search) {
      const searchFields = ['name', 'description', 'brand'];
      const searchQuery = {
        $or: searchFields.map(field => ({
          [field]: { $regex: this.reqQuery.search, $options: 'i' }
        }))
      };
      this.query = this.query.find(searchQuery);
    }
    return this;
  }

  // Select fields
  select() {
    if (this.reqQuery.select) {
      const fields = this.reqQuery.select.split(',').join(' ');
      this.query = this.query.select(fields);
    } else {
      this.query = this.query.select('-__v');
    }
    return this;
  }

  // Sort
  sort() {
    if (this.reqQuery.sort) {
      const sortBy = this.reqQuery.sort.split(',').join(' ');
      this.query = this.query.sort(sortBy);
    } else {
      this.query = this.query.sort('-createdAt');
    }
    return this;
  }

  // Pagination
  paginate() {
    const page = parseInt(this.reqQuery.page, 10) || 1;
    const limit = parseInt(this.reqQuery.limit, 10) || 25;
    const startIndex = (page - 1) * limit;
    const endIndex = page * limit;
    const total = this.query.clone().countDocuments();

    this.query = this.query.skip(startIndex).limit(limit);
    
    this.pagination = {
      page,
      limit,
      startIndex,
      endIndex,
      total
    };

    return this;
  }

  // Populate
  populateQuery() {
    if (this.populate) {
      if (Array.isArray(this.populate)) {
        this.populate.forEach(pop => {
          this.query = this.query.populate(pop);
        });
      } else {
        this.query = this.query.populate(this.populate);
      }
    }
    return this;
  }

  // Execute query
  async getResults() {
    const results = await this.query;
    const total = await this.pagination.total;
    const pagination = { ...this.pagination };
    
    // Calculate pagination
    if (this.pagination.endIndex < total) {
      pagination.next = {
        page: this.pagination.page + 1,
        limit: this.pagination.limit
      };
    }

    if (this.pagination.startIndex > 0) {
      pagination.prev = {
        page: this.pagination.page - 1,
        limit: this.pagination.limit
      };
    }

    return {
      success: true,
      count: results.length,
      pagination,
      data: results
    };
  }
}

// @desc    Advanced query middleware
// @usage   Add to route as second parameter: advancedResults(Model, [populate])
const advancedResults = (model, populate) =>
  asyncHandler(async (req, res, next) => {
    // Create new instance
    const advancedResults = new AdvancedResults(model, populate);
    
    // Set request query
    advancedResults.reqQuery = req.query;
    
    // Execute query chain
    const results = await advancedResults
      .filter()
      .search()
      .select()
      .sort()
      .paginate()
      .populateQuery()
      .getResults();

    res.advancedResults = {
      success: true,
      count: results.data.length,
      pagination: results.pagination,
      data: results.data
    };

    next();
  });

module.exports = advancedResults;
