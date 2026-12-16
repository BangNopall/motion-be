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
    'PGRST116': 404, // PostgREST: .single() matched no row
};

const GENERIC_MESSAGES = {
    400: 'Permintaan tidak valid.',
    404: 'Data tidak ditemukan.',
    409: 'Data sudah ada.',
};

// Clients always get {status, message: string}. Error objects (PostgREST, Storage, thrown)
// are logged here and never sent, so schema details do not leak.
const error = (res, message, statusCode) => {
    const status = statusCode || POSTGRES_CLIENT_ERRORS[message?.code] || 500;
    if (typeof message !== 'string') {
        console.error(message);
        message = GENERIC_MESSAGES[status] || 'Terjadi kesalahan pada server.';
    }
    return res.status(status).json({
        status: 'error',
        message,
    });
}

module.exports = {
    success,
    error
}