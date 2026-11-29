import Foundation
import Capacitor
import AuthenticationServices
import SafariServices

/**
 * Sign in with the server's identity provider (OIDC) in the system browser
 * (lib/oidc-app.js). ASWebAuthenticationSession shows the provider's page with Safari's cookies
 * and passwords, and catches the way back on the opengym scheme itself, so the code never goes
 * through the app's URL handler where another app could have claimed the scheme.
 *
 * Also exposes `openSheet({ url })` via SFSafariViewController so native-to-web handoffs
 * (such as Nutrition) open smoothly inside the app and notify JS immediately upon dismissal.
 *
 * Usage from JS:
 *   const OidcBrowser = registerPlugin('OidcBrowser');
 *   await OidcBrowser.open({ url });       // { url: 'ptdcoach://oidc?...' }; rejects 'cancelled' or 'failed'
 *   await OidcBrowser.openSheet({ url });  // { closed: true } once user taps Done
 */
@objc(OidcBrowserPlugin)
public class OidcBrowserPlugin: CAPPlugin, CAPBridgedPlugin, ASWebAuthenticationPresentationContextProviding, SFSafariViewControllerDelegate {
    public let identifier = "OidcBrowserPlugin"
    public let jsName = "OidcBrowser"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "open", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSheet", returnType: CAPPluginReturnPromise),
    ]
    private var session: ASWebAuthenticationSession?
    private var sheetCall: CAPPluginCall?

    @objc func open(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              url.scheme == "https" || url.scheme == "http" else {
            call.reject("not a web address", "failed")
            return
        }
        let callbackScheme = call.getString("callbackScheme") ?? "ptdcoach"
        let allowedHosts = callbackScheme == "opengym" ? ["oidc", "openrouter"] : ["oidc"]
        DispatchQueue.main.async {
            let session = ASWebAuthenticationSession(url: url, callbackURLScheme: callbackScheme) { [weak self] back, error in
                self?.session = nil
                if let e = error as? ASWebAuthenticationSessionError, e.code == .canceledLogin {
                    call.reject("cancelled", "cancelled")
                    return
                }
                guard error == nil, let back = back, let host = back.host, allowedHosts.contains(host) else {
                    call.reject("the sign-in did not come back", "failed", error)
                    return
                }
                call.resolve(["url": back.absoluteString])
            }
            session.presentationContextProvider = self
            // Shares Safari's session, so someone already signed in at the provider is not asked again.
            session.prefersEphemeralWebBrowserSession = false
            self.session = session
            if !session.start() {
                self.session = nil
                call.reject("the browser could not open", "failed")
            }
        }
    }

    @objc func openSheet(_ call: CAPPluginCall) {
        guard let raw = call.getString("url"), let url = URL(string: raw),
              url.scheme == "https" || url.scheme == "http" else {
            call.reject("not a web address", "failed")
            return
        }
        DispatchQueue.main.async { [weak self] in
            guard let self = self, let presenter = self.bridge?.viewController else {
                call.reject("no view controller", "failed")
                return
            }
            let vc = SFSafariViewController(url: url)
            vc.delegate = self
            vc.modalPresentationStyle = .pageSheet
            vc.dismissButtonStyle = .done
            self.sheetCall?.resolve(["closed": true])
            self.sheetCall = call
            presenter.present(vc, animated: true)
        }
    }

    public func safariViewControllerDidFinish(_ controller: SFSafariViewController) {
        let pending = self.sheetCall
        self.sheetCall = nil
        pending?.resolve(["closed": true])
    }

    public func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        return bridge?.viewController?.view.window ?? ASPresentationAnchor()
    }
}
