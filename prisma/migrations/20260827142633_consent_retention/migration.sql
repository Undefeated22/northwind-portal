-- DropForeignKey
ALTER TABLE "ThirdPartyConsent" DROP CONSTRAINT "ThirdPartyConsent_integrationId_fkey";

-- DropForeignKey
ALTER TABLE "ThirdPartyConsent" DROP CONSTRAINT "ThirdPartyConsent_userId_fkey";

-- AddForeignKey
ALTER TABLE "ThirdPartyConsent" ADD CONSTRAINT "ThirdPartyConsent_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "ThirdPartyIntegration"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThirdPartyConsent" ADD CONSTRAINT "ThirdPartyConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

