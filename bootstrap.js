const moduleAlias = require('module-alias');


moduleAlias.addAliases({
  // Core Modules
  '@app-core/validator': `${__dirname}/core/validator-vsl`,
  '@app-core/errors': `${__dirname}/core/errors`,
  '@app-core/logger': `${__dirname}/core/logger`,
  '@app-core/security': `${__dirname}/core/security`,
  '@app-core/mongoose': `${__dirname}/core/mongoose`,
  '@app-core/randomness': `${__dirname}/core/randomness`,
  '@app-core/queue': `${__dirname}/core/queue`,
  '@app-core/server': `${__dirname}/core/express`,
  '@app-core/repository-factory': `${__dirname}/core/repository-factory`,
  
  // Application Modules
  '@app/messages': `${__dirname}/messages`,
  '@app/services': `${__dirname}/services`,
  '@app/middlewares': `${__dirname}/middlewares`,
  '@app/repository': `${__dirname}/repository`,
  '@app/models': `${__dirname}/models`,
  '@app/mock-models': `${__dirname}/mock-models`,
});


const app = require('./app');

// Example minimal server start (replace with your actual server boot logic)
try {
  const PORT = process.env.PORT || 3000;
  if (app && app.listen) {
      app.listen(PORT, () => {
          console.log(`Server listening on port ${PORT}`);
      });
  } else {
      console.log('Aliases configured. Running main app logic...');
  }
} catch (error) {
    console.error('Fatal error during application bootstrap:', error.message);
}