// ============================================================
//  ArkFins AI — Azure Infrastructure (Bicep)
//  Provisions: App Service + PostgreSQL Flexible + Key Vault
//              + Application Insights + Log Analytics
// ============================================================

targetScope = 'resourceGroup'

// ── Parameters ──

@description('Environment name')
@allowed(['dev', 'staging', 'prod'])
param environment string = 'dev'

@description('Azure region')
param location string = resourceGroup().location

@description('Application name prefix')
param appName string = 'arkfins'

@description('PostgreSQL administrator login')
param dbAdminLogin string = 'arkfinsadmin'

@secure()
@description('PostgreSQL administrator password')
param dbAdminPassword string

@secure()
@description('JWT signing secret')
param jwtSecret string

@secure()
@description('Stripe secret key (leave empty for stub mode)')
param stripeSecretKey string = ''

@secure()
@description('Stripe publishable key')
param stripePublishableKey string = ''

@secure()
@description('Stripe webhook secret')
param stripeWebhookSecret string = ''

@description('App Service Plan SKU')
param appServiceSku string = environment == 'prod' ? 'P1v3' : 'B1'

@description('PostgreSQL SKU')
param dbSku string = environment == 'prod' ? 'GP_Standard_D2ds_v4' : 'B_Standard_B1ms'

@description('PostgreSQL storage size in GB')
param dbStorageGb int = environment == 'prod' ? 128 : 32

// ── Variables ──

var suffix = '${appName}-${environment}'
var tags = {
  app: appName
  environment: environment
  managedBy: 'bicep'
}

// ── Log Analytics Workspace ──

resource logAnalytics 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${suffix}'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: environment == 'prod' ? 90 : 30
  }
}

// ── Application Insights ──

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'ai-${suffix}'
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logAnalytics.id
    IngestionMode: 'LogAnalytics'
    publicNetworkAccessForIngestion: 'Enabled'
    publicNetworkAccessForQuery: 'Enabled'
  }
}

// ── Key Vault ──

resource keyVault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: 'kv-${suffix}'
  location: location
  tags: tags
  properties: {
    sku: { family: 'A', name: 'standard' }
    tenantId: subscription().tenantId
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 30
    networkAcls: {
      defaultAction: 'Allow'
      bypass: 'AzureServices'
    }
  }
}

// Store secrets in Key Vault
resource secretDbPassword 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'db-password'
  properties: { value: dbAdminPassword }
}

resource secretJwt 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = {
  parent: keyVault
  name: 'jwt-secret'
  properties: { value: jwtSecret }
}

resource secretStripeKey 'Microsoft.KeyVault/vaults/secrets@2023-07-01' = if (!empty(stripeSecretKey)) {
  parent: keyVault
  name: 'stripe-secret-key'
  properties: { value: stripeSecretKey }
}

// ── PostgreSQL Flexible Server ──

resource dbServer 'Microsoft.DBforPostgreSQL/flexibleServers@2023-12-01-preview' = {
  name: 'pg-${suffix}'
  location: location
  tags: tags
  sku: { name: dbSku, tier: environment == 'prod' ? 'GeneralPurpose' : 'Burstable' }
  properties: {
    version: '16'
    administratorLogin: dbAdminLogin
    administratorLoginPassword: dbAdminPassword
    storage: { storageSizeGB: dbStorageGb }
    backup: {
      backupRetentionDays: environment == 'prod' ? 35 : 7
      geoRedundantBackup: environment == 'prod' ? 'Enabled' : 'Disabled'
    }
    highAvailability: {
      mode: environment == 'prod' ? 'ZoneRedundant' : 'Disabled'
    }
  }
}

// Allow Azure services to connect
resource dbFirewall 'Microsoft.DBforPostgreSQL/flexibleServers/firewallRules@2023-12-01-preview' = {
  parent: dbServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

// Database
resource database 'Microsoft.DBforPostgreSQL/flexibleServers/databases@2023-12-01-preview' = {
  parent: dbServer
  name: 'arkfins'
  properties: { charset: 'UTF8', collation: 'en_US.utf8' }
}

// ── App Service Plan ──

resource appServicePlan 'Microsoft.Web/serverfarms@2023-12-01' = {
  name: 'plan-${suffix}'
  location: location
  tags: tags
  kind: 'linux'
  sku: { name: appServiceSku }
  properties: { reserved: true }
}

// ── Web App ──

resource webApp 'Microsoft.Web/sites@2023-12-01' = {
  name: 'app-${suffix}'
  location: location
  tags: tags
  kind: 'app,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: appServicePlan.id
    httpsOnly: true
    siteConfig: {
      linuxFxVersion: 'NODE|20-lts'
      alwaysOn: environment == 'prod'
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      http20Enabled: true
      healthCheckPath: '/api/healthz'
      appSettings: [
        { name: 'NODE_ENV',                    value: environment == 'prod' ? 'production' : environment }
        { name: 'PORT',                        value: '8080' }
        { name: 'WEBSITE_PORT',                value: '8080' }
        { name: 'DATABASE_URL',                value: 'postgresql://${dbAdminLogin}:${dbAdminPassword}@${dbServer.properties.fullyQualifiedDomainName}:5432/arkfins?sslmode=require' }
        { name: 'JWT_SECRET',                  value: '@Microsoft.KeyVault(VaultName=${keyVault.name};SecretName=jwt-secret)' }
        { name: 'JWT_EXPIRES_IN',              value: '1h' }
        { name: 'CORS_ORIGIN',                value: 'https://app-${suffix}.azurewebsites.net' }
        { name: 'APPINSIGHTS_INSTRUMENTATIONKEY', value: appInsights.properties.InstrumentationKey }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsights.properties.ConnectionString }
        { name: 'STRIPE_SECRET_KEY',           value: !empty(stripeSecretKey) ? '@Microsoft.KeyVault(VaultName=${keyVault.name};SecretName=stripe-secret-key)' : '' }
        { name: 'STRIPE_PUBLISHABLE_KEY',      value: stripePublishableKey }
        { name: 'STRIPE_WEBHOOK_SECRET',       value: stripeWebhookSecret }
        { name: 'SCM_DO_BUILD_DURING_DEPLOYMENT', value: 'true' }
      ]
    }
  }
}

// Grant Web App access to Key Vault secrets
resource kvRoleAssignment 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(keyVault.id, webApp.id, '4633458b-17de-408a-b874-0445c86b69e6')
  scope: keyVault
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', '4633458b-17de-408a-b874-0445c86b69e6') // Key Vault Secrets User
    principalId: webApp.identity.principalId
    principalType: 'ServicePrincipal'
  }
}

// ── Auto-scale (prod only) ──

resource autoScale 'Microsoft.Insights/autoscalesettings@2022-10-01' = if (environment == 'prod') {
  name: 'autoscale-${suffix}'
  location: location
  tags: tags
  properties: {
    enabled: true
    targetResourceUri: appServicePlan.id
    profiles: [
      {
        name: 'default'
        capacity: { minimum: '2', maximum: '10', default: '2' }
        rules: [
          {
            metricTrigger: {
              metricName: 'CpuPercentage'
              metricResourceUri: appServicePlan.id
              timeGrain: 'PT1M'
              statistic: 'Average'
              timeWindow: 'PT5M'
              timeAggregation: 'Average'
              operator: 'GreaterThan'
              threshold: 70
            }
            scaleAction: { direction: 'Increase', type: 'ChangeCount', value: '1', cooldown: 'PT5M' }
          }
          {
            metricTrigger: {
              metricName: 'CpuPercentage'
              metricResourceUri: appServicePlan.id
              timeGrain: 'PT1M'
              statistic: 'Average'
              timeWindow: 'PT10M'
              timeAggregation: 'Average'
              operator: 'LessThan'
              threshold: 25
            }
            scaleAction: { direction: 'Decrease', type: 'ChangeCount', value: '1', cooldown: 'PT10M' }
          }
        ]
      }
    ]
  }
}

// ── Outputs ──

output webAppName string = webApp.name
output webAppUrl string = 'https://${webApp.properties.defaultHostName}'
output dbServerFqdn string = dbServer.properties.fullyQualifiedDomainName
output keyVaultName string = keyVault.name
output appInsightsKey string = appInsights.properties.InstrumentationKey
