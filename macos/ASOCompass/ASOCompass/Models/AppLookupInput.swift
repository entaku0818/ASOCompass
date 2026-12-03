import Foundation

/// Resolves only store-owned URLs. Plain text remains a name search in the selected store.
struct AppLookupInput {
    let value: String
    let platform: String
    let isDirect: Bool

    static func resolve(_ raw: String, platform: String) throws -> Self {
        let value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if value.contains("://") || value.hasPrefix("apps.apple.com/") || value.hasPrefix("play.google.com/") {
            let text = value.contains("://") ? value : "https://" + value
            guard let url = URLComponents(string: text), url.scheme == "https", url.user == nil else { throw LookupError.invalidURL }
            if url.host == "apps.apple.com",
               let part = url.path.split(separator: "/").last,
               part.hasPrefix("id"), part.dropFirst(2).allSatisfy(\.isNumber), part.count > 2 {
                return Self(value: String(part.dropFirst(2)), platform: "ios", isDirect: true)
            }
            if url.host == "play.google.com", url.path == "/store/apps/details",
               let id = url.queryItems?.first(where: { $0.name == "id" })?.value,
               id.range(of: #"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$"#, options: .regularExpression) != nil {
                return Self(value: id, platform: "android", isDirect: true)
            }
            throw LookupError.invalidURL
        }
        return Self(value: value, platform: platform, isDirect: value.range(of: #"^([0-9]+|[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+)$"#, options: .regularExpression) != nil)
    }

    enum LookupError: LocalizedError {
        case invalidURL
        var errorDescription: String? { "App StoreまたはGoogle PlayのアプリURLを貼り付けてください。" }
    }
}
