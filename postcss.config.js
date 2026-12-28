module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {
      overrideBrowserslist: [
        'Chrome >= 44',
        'Android >= 6',
        'last 2 versions',
        'iOS >= 12',
      ],
    },
  },
};
