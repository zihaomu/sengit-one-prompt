import Foundation
import Vision
import AppKit
let args = CommandLine.arguments.dropFirst()
for path in args {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { continue }
    let req = VNClassifyImageRequest()
    let handler = VNImageRequestHandler(cgImage: cg, options: [:])
    do {
        try handler.perform([req])
        let top = (req.results ?? []).prefix(10).map { "\($0.identifier):\(String(format: "%.2f", $0.confidence))" }
        print(URL(fileURLWithPath: path).lastPathComponent, "=>", top.joined(separator: ", "))
    } catch { print("error", error) }
}
