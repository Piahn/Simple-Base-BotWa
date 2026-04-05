module.exports = {
  encode: function(text) {
    return Buffer.from(((Buffer.from(text, 'utf-8').toString('base64')).replace(/[a-z]/gi, c => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))), 'utf-8').toString('base64');
  },
  decode: function(text) {
    return Buffer.from((Buffer.from(text, "base64").toString("utf-8").replace(/[a-z]/gi, c => String.fromCharCode(c.charCodeAt(0) + (c.toLowerCase() < 'n' ? 13 : -13)))), 'base64').toString('utf-8');
  }
}
