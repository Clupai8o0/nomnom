import SafariServices
import SwiftUI

struct SafariSheet: UIViewControllerRepresentable
{
    let url: URL

    func makeUIViewController(context: Context) -> SFSafariViewController
    {
        SFSafariViewController(url: url)
    }

    func updateUIViewController(_ uiViewController: SFSafariViewController, context: Context) {}
}

extension URL: @retroactive Identifiable
{
    public var id: String { absoluteString }
}