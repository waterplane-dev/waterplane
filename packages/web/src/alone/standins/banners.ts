/**
 * `core/Banners.tsx` in a page with no banners and no sealed sign-ins (`tokenVault.ts` seals them only for the main app's lock,
 * which is not here): `PairForm.tsx` takes two functions from it. Asked anyway, they refuse in words and claim nothing.
 */
type Real = typeof import("../../core/Banners.tsx");

const NOT_SEALED = "This app does not lock its sign-ins, so there is nothing to open.";
const nothing = (() => null) as never;
export const rewrapAfterPair: Real["rewrapAfterPair"] = async () => NOT_SEALED;
export const unlockSignIns: Real["unlockSignIns"] = async () => NOT_SEALED;
export const armAppLock: Real["armAppLock"] = () => {};
export const useSealWaiting: Real["useSealWaiting"] = () => false;
export const restartOfferClosed: Real["restartOfferClosed"] = () => true;
export const AppLockGate: Real["AppLockGate"] = nothing;
export const SealGate = nothing as Real["SealGate"];
export const HaltBanner: Real["HaltBanner"] = nothing;
export const InsecureBanner: Real["InsecureBanner"] = nothing;
export const CertExpiryBanner: Real["CertExpiryBanner"] = nothing;
export const PhoneSetupBanner: Real["PhoneSetupBanner"] = nothing;
export const UpdatesBanner: Real["UpdatesBanner"] = nothing;
export const CliUpdateBanner: Real["CliUpdateBanner"] = nothing;
export const CliRestartBanner: Real["CliRestartBanner"] = nothing;
