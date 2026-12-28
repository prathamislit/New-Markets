import Foundation
import Security

#if !PORTFOLIO_KEYCHAIN_TEST
@main
#endif
struct PortfolioKeychain {
    static let service = "in.pnsresearch.nse-portfolio"
    static let account = "local-portfolio-v1"

    static func main() {
        guard CommandLine.arguments.count == 2, CommandLine.arguments[1] == "get-or-create" else {
            fputs("Usage: portfolio-keychain get-or-create\n", stderr)
            exit(2)
        }
        do {
            let key = try getOrCreate()
            print(key.base64EncodedString())
        } catch {
            fputs("Portfolio Keychain unavailable\n", stderr)
            exit(1)
        }
    }

    static func getOrCreate(service: String = service, account: String = account) throws -> Data {
        // macOS applies kSecAttrAccessible only in the data protection keychain.
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecUseDataProtectionKeychain as String: true,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecSuccess, let data = found as? Data, data.count == 32 { return data }
        guard status == errSecItemNotFound else { throw KeyError.unavailable(status) }

        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            throw KeyError.unavailable(errSecNotAvailable)
        }
        let item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecUseDataProtectionKeychain as String: true,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            kSecValueData as String: Data(bytes)
        ]
        let added = SecItemAdd(item as CFDictionary, nil)
        if added == errSecDuplicateItem {
            found = nil
            let retry = SecItemCopyMatching(query as CFDictionary, &found)
            if retry == errSecSuccess,
               let data = found as? Data, data.count == 32 { return data }
            throw KeyError.unavailable(retry)
        }
        guard added == errSecSuccess else { throw KeyError.unavailable(added) }
        return Data(bytes)
    }

    enum KeyError: Error { case unavailable(OSStatus) }
}
