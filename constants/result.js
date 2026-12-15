const success = (res, data) => {
    return res.status(200).json({
        status: 'success',
        data,
    });
}

// Postgres constraint errors are caused by the request, not the server.
const POSTGRES_CLIENT_ERRORS = {
    '23505': 409, // unique violation
    '23502': 400, // not-null violation
    '23503': 400, // foreign key violation
    '23514': 400, // check violation
    '22P02': 400, // invalid text representation
};

const error = (res, message, statusCode) => {
    const status = statusCode || POSTGRES_CLIENT_ERRORS[message?.code] || 500;
    return res.status(status).json({
        status: 'error',
        message,
    });
}

module.exports = {
    success,
    error
}