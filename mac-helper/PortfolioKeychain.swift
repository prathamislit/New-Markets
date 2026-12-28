import Foundation
import Security

@main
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

    static func getOrCreate() throws -> Data {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var found: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &found)
        if status == errSecSuccess, let data = found as? Data, data.count == 32 { return data }
        guard status == errSecItemNotFound else { throw KeyError.unavailable }

        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            throw KeyError.unavailable
        }
        let item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
            kSecValueData as String: Data(bytes)
        ]
        let added = SecItemAdd(item as CFDictionary, nil)
        if added == errSecDuplicateItem {
            found = nil
            if SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess,
               let data = found as? Data, data.count == 32 { return data }
        }
        guard added == errSecSuccess else { throw KeyError.unavailable }
        return Data(bytes)
    }

    enum KeyError: Error { case unavailable }
}
