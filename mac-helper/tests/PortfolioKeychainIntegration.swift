import Foundation
import Security

@main
struct PortfolioKeychainIntegration {
    static func main() {
        do { try run() }
        catch {
            fputs("Isolated Keychain check failed: \(error)\n", stderr)
            exit(1)
        }
    }

    static func run() throws {
        let service = "in.pnsresearch.nse-portfolio.test.\(UUID().uuidString)"
        let account = "isolated-test"
        let lookup: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecUseDataProtectionKeychain as String: true,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account
        ]
        defer { SecItemDelete(lookup as CFDictionary) }

        let first = try PortfolioKeychain.getOrCreate(service: service, account: account)
        guard first.count == 32 else { throw TestError.invalidKey }
        let second = try PortfolioKeychain.getOrCreate(service: service, account: account)
        guard first == second else { throw TestError.changedKey }

        var attributes: CFTypeRef?
        var query = lookup
        query[kSecReturnAttributes as String] = true
        guard SecItemCopyMatching(query as CFDictionary, &attributes) == errSecSuccess,
            let item = attributes as? [String: Any],
            item[kSecAttrAccessible as String] as? String == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String
        else { throw TestError.wrongProtection }

        let corruptService = "\(service).invalid"
        var invalidItem = lookup
        invalidItem[kSecAttrService as String] = corruptService
        invalidItem[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
        invalidItem[kSecValueData as String] = Data(repeating: 1, count: 16)
        var invalidLookup = lookup
        invalidLookup[kSecAttrService as String] = corruptService
        defer { SecItemDelete(invalidLookup as CFDictionary) }
        guard SecItemAdd(invalidItem as CFDictionary, nil) == errSecSuccess else {
            throw TestError.cannotSeedInvalidKey
        }
        do {
            _ = try PortfolioKeychain.getOrCreate(service: corruptService, account: account)
            throw TestError.acceptedInvalidKey
        } catch PortfolioKeychain.KeyError.unavailable(_) {}

        print("Isolated Keychain roundtrip and access policy passed")
    }

    enum TestError: Error {
        case invalidKey, changedKey, wrongProtection, cannotSeedInvalidKey, acceptedInvalidKey
    }
}
