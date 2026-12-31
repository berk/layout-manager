// Layout Manager's helper. Moves windows for the Stream Deck plugin through the Accessibility API.
//
//   window-helper status              Accessibility access and the connected displays
//   window-helper list                Displays and the windows on the current desktop
//   window-helper apply <json>        Moves, resizes, raises, and focuses windows
//   window-helper prompt              Asks macOS for Accessibility access
//   window-helper open-settings       Opens the Accessibility pane in System Settings
//
// Every command prints one JSON object: {"status":"ok","value":...} or {"status":"error","message":...}.

import AppKit
import ApplicationServices

struct Frame: Codable {
	var x: Double
	var y: Double
	var width: Double
	var height: Double

	init(_ rect: CGRect) {
		x = rect.origin.x
		y = rect.origin.y
		width = rect.size.width
		height = rect.size.height
	}

	var rect: CGRect { CGRect(x: x, y: y, width: width, height: height) }
}

struct DisplayInfo: Codable {
	var id: String
	var name: String
	var frame: Frame
	/// The usable area, without the menu bar and the Dock.
	var visible: Frame
}

struct WindowInfo: Codable {
	var id: Int
	var pid: Int
	var app: String
	var bundleId: String
	var title: String
	var frame: Frame
	var display: String
}

struct AppInfo: Codable {
	var bundleId: String
	var name: String
}

struct Listing: Codable {
	var trusted: Bool
	var displays: [DisplayInfo]
	var windows: [WindowInfo]
	/// Regular apps that are running, for assigning apps to cells.
	var apps: [AppInfo]
	var frontmostPid: Int?
	/// The window that has keyboard focus, when Accessibility access allows reading it.
	var focusedId: Int?
}

struct Placement: Codable {
	var id: Int
	var pid: Int
	var frame: Frame?
	var raise: Bool?
}

struct ApplyRequest: Codable {
	var placements: [Placement]
	var focus: Placement?
}

struct ApplyResult: Codable {
	/// The frame each window ended up with, which can differ from the requested one.
	var frames: [String: Frame]
	var missing: [Int]
}

enum HelperError: Error {
	case message(String)
}

// MARK: - Output

func printJSON<T: Encodable>(_ value: T) {
	let encoder = JSONEncoder()
	encoder.outputFormatting = [.sortedKeys]
	if let data = try? encoder.encode(value), let text = String(data: data, encoding: .utf8) {
		print(text)
	}
}

struct Response<V: Encodable>: Encodable {
	let status = "ok"
	let value: V
}

func succeed<T: Encodable>(_ value: T) -> Never {
	printJSON(Response(value: value))
	exit(0)
}

func fail(_ message: String) -> Never {
	printJSON(["status": "error", "message": message])
	exit(0)
}

// MARK: - Displays

/// The height of the primary display, used to flip AppKit's bottom-left coordinates.
let primaryHeight: CGFloat = {
	let id = CGMainDisplayID()
	return CGDisplayBounds(id).height
}()

/// Converts an AppKit rectangle, measured up from the bottom of the primary display, to the
/// top-left coordinates that windows and Accessibility use.
func topLeft(_ rect: NSRect) -> CGRect {
	CGRect(x: rect.origin.x, y: primaryHeight - rect.origin.y - rect.height, width: rect.width, height: rect.height)
}

func displayID(of screen: NSScreen) -> CGDirectDisplayID? {
	(screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber)?.uint32Value
}

func displayUUID(_ id: CGDirectDisplayID) -> String {
	guard let uuid = CGDisplayCreateUUIDFromDisplayID(id)?.takeRetainedValue() else { return "display-\(id)" }
	return CFUUIDCreateString(nil, uuid) as String
}

func displays() -> [DisplayInfo] {
	NSScreen.screens.compactMap { screen in
		guard let id = displayID(of: screen) else { return nil }
		return DisplayInfo(
			id: displayUUID(id),
			name: screen.localizedName,
			frame: Frame(topLeft(screen.frame)),
			visible: Frame(topLeft(screen.visibleFrame)))
	}
}

/// The display that holds most of a window.
func display(for rect: CGRect, in displays: [DisplayInfo]) -> String {
	var best = displays.first?.id ?? ""
	var bestArea: CGFloat = -1
	for display in displays {
		let overlap = display.frame.rect.intersection(rect)
		let area = overlap.isNull ? 0 : overlap.width * overlap.height
		if area > bestArea {
			bestArea = area
			best = display.id
		}
	}
	return best
}

// MARK: - Accessibility helpers

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
	var value: CFTypeRef?
	guard AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success else { return nil }
	return value
}

func stringAttribute(_ element: AXUIElement, _ name: String) -> String? {
	attribute(element, name) as? String
}

func boolAttribute(_ element: AXUIElement, _ name: String) -> Bool {
	(attribute(element, name) as? Bool) ?? false
}

func frame(of window: AXUIElement) -> CGRect? {
	guard let positionValue = attribute(window, kAXPositionAttribute), let sizeValue = attribute(window, kAXSizeAttribute),
		CFGetTypeID(positionValue) == AXValueGetTypeID(), CFGetTypeID(sizeValue) == AXValueGetTypeID()
	else { return nil }
	var position = CGPoint.zero
	var size = CGSize.zero
	AXValueGetValue(positionValue as! AXValue, .cgPoint, &position)
	AXValueGetValue(sizeValue as! AXValue, .cgSize, &size)
	return CGRect(origin: position, size: size)
}

func windows(of app: AXUIElement) -> [AXUIElement] {
	guard let value = attribute(app, kAXWindowsAttribute), let list = value as? [AXUIElement] else { return [] }
	return list
}

/// Finds an app's Accessibility window by its window server ID.
func axWindow(pid: pid_t, id: CGWindowID) -> AXUIElement? {
	let app = AXUIElementCreateApplication(pid)
	AXUIElementSetMessagingTimeout(app, 1.0)
	for window in windows(of: app) {
		var windowID: CGWindowID = 0
		if _AXUIElementGetWindow(window, &windowID) == .success, windowID == id { return window }
	}
	return nil
}

func isResizable(_ window: AXUIElement) -> Bool {
	var settable = DarwinBoolean(false)
	guard AXUIElementIsAttributeSettable(window, kAXSizeAttribute as CFString, &settable) == .success else { return false }
	return settable.boolValue
}

// MARK: - Listing

struct ServerWindow {
	var id: CGWindowID
	var pid: pid_t
	var owner: String
	var title: String
	var bounds: CGRect
}

/// Normal windows on the current desktop, front to back.
func serverWindows() -> [ServerWindow] {
	let options: CGWindowListOption = [.optionOnScreenOnly, .excludeDesktopElements]
	guard let list = CGWindowListCopyWindowInfo(options, kCGNullWindowID) as? [[String: Any]] else { return [] }
	return list.compactMap { info in
		guard let layer = info[kCGWindowLayer as String] as? Int, layer == 0,
			let id = info[kCGWindowNumber as String] as? CGWindowID,
			let pid = info[kCGWindowOwnerPID as String] as? pid_t,
			let boundsDict = info[kCGWindowBounds as String] as? NSDictionary,
			let bounds = CGRect(dictionaryRepresentation: boundsDict)
		else { return nil }
		return ServerWindow(
			id: id,
			pid: pid,
			owner: info[kCGWindowOwnerName as String] as? String ?? "",
			title: info[kCGWindowName as String] as? String ?? "",
			bounds: bounds)
	}
}

func focusedWindowID() -> Int? {
	guard let front = NSWorkspace.shared.frontmostApplication else { return nil }
	let app = AXUIElementCreateApplication(front.processIdentifier)
	AXUIElementSetMessagingTimeout(app, 1.0)
	guard let value = attribute(app, kAXFocusedWindowAttribute), CFGetTypeID(value) == AXUIElementGetTypeID() else { return nil }
	var id: CGWindowID = 0
	guard _AXUIElementGetWindow(value as! AXUIElement, &id) == .success else { return nil }
	return Int(id)
}

func list() -> Listing {
	let trusted = AXIsProcessTrusted()
	let displays = displays()
	var windows: [WindowInfo] = []

	if trusted {
		for server in serverWindows() {
			guard let app = NSRunningApplication(processIdentifier: server.pid), app.activationPolicy == .regular,
				app.bundleIdentifier != Bundle.main.bundleIdentifier, server.owner != "Stream Deck"
			else { continue }
			guard let window = axWindow(pid: server.pid, id: server.id),
				stringAttribute(window, kAXSubroleAttribute) == kAXStandardWindowSubrole,
				!boolAttribute(window, kAXMinimizedAttribute),
				!boolAttribute(window, "AXFullScreen"),
				isResizable(window)
			else { continue }
			let rect = frame(of: window) ?? server.bounds
			windows.append(
				WindowInfo(
					id: Int(server.id),
					pid: Int(server.pid),
					app: app.localizedName ?? server.owner,
					bundleId: app.bundleIdentifier ?? "",
					title: stringAttribute(window, kAXTitleAttribute) ?? server.title,
					frame: Frame(rect),
					display: display(for: rect, in: displays)))
		}
	}

	let apps = NSWorkspace.shared.runningApplications
		.filter { $0.activationPolicy == .regular && $0.bundleIdentifier != nil && $0.localizedName != "Stream Deck" }
		.map { AppInfo(bundleId: $0.bundleIdentifier!, name: $0.localizedName ?? $0.bundleIdentifier!) }
		.sorted { $0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending }

	return Listing(
		trusted: trusted,
		displays: displays,
		windows: windows,
		apps: apps,
		frontmostPid: NSWorkspace.shared.frontmostApplication.map { Int($0.processIdentifier) },
		focusedId: trusted ? focusedWindowID() : nil)
}

// MARK: - Applying frames

func setFrame(_ window: AXUIElement, _ target: CGRect) {
	var size = target.size
	var origin = target.origin
	guard let sizeValue = AXValueCreate(.cgSize, &size), let positionValue = AXValueCreate(.cgPoint, &origin) else { return }
	// Size, then position, then size again: a window that couldn't shrink at its old spot can shrink at the new one.
	AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, sizeValue)
	AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, positionValue)
	AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, sizeValue)
}

func apply(_ request: ApplyRequest) -> ApplyResult {
	guard AXIsProcessTrusted() else { fail("notAllowed") }
	var result = ApplyResult(frames: [:], missing: [])

	// Chromium and Electron apps animate Accessibility changes while this flag is on, which makes resizing unreliable.
	let pids = Set(request.placements.map { pid_t($0.pid) } + (request.focus.map { [pid_t($0.pid)] } ?? []))
	var enhanced: [AXUIElement] = []
	for pid in pids {
		let app = AXUIElementCreateApplication(pid)
		if boolAttribute(app, "AXEnhancedUserInterface") {
			AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanFalse)
			enhanced.append(app)
		}
	}

	var elements: [Int: AXUIElement] = [:]
	for placement in request.placements {
		guard let window = axWindow(pid: pid_t(placement.pid), id: CGWindowID(placement.id)) else {
			result.missing.append(placement.id)
			continue
		}
		elements[placement.id] = window
		if let frame = placement.frame { setFrame(window, frame.rect) }
	}

	// Raise back to front, so the first placement ends up on top.
	for placement in request.placements.reversed() where placement.raise == true {
		if let window = elements[placement.id] { AXUIElementPerformAction(window, kAXRaiseAction as CFString) }
	}

	if let focus = request.focus {
		let window = elements[focus.id] ?? axWindow(pid: pid_t(focus.pid), id: CGWindowID(focus.id))
		if let window {
			NSRunningApplication(processIdentifier: pid_t(focus.pid))?.activate()
			AXUIElementSetAttributeValue(window, kAXMainAttribute as CFString, kCFBooleanTrue)
			AXUIElementPerformAction(window, kAXRaiseAction as CFString)
		}
	}

	for app in enhanced {
		AXUIElementSetAttributeValue(app, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue)
	}

	for placement in request.placements {
		if let window = elements[placement.id], let rect = frame(of: window) { result.frames[String(placement.id)] = Frame(rect) }
	}
	return result
}

// MARK: - Private API

/// Returns the window server ID of an Accessibility window. Used by every macOS window manager.
@_silgen_name("_AXUIElementGetWindow")
func _AXUIElementGetWindow(_ element: AXUIElement, _ id: UnsafeMutablePointer<CGWindowID>) -> AXError

// MARK: - Main

// AppKit needs to be set up before NSScreen reports the displays.
_ = NSApplication.shared

let arguments = CommandLine.arguments
switch arguments.count > 1 ? arguments[1] : "" {
case "status", "list":
	succeed(list())
case "apply":
	guard arguments.count > 2, let data = arguments[2].data(using: .utf8),
		let request = try? JSONDecoder().decode(ApplyRequest.self, from: data)
	else { fail("The window changes could not be read.") }
	succeed(apply(request))
case "prompt":
	let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
	succeed(AXIsProcessTrustedWithOptions(options))
case "open-settings":
	let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!
	NSWorkspace.shared.open(url)
	succeed(true)
default:
	fail("Unknown command.")
}
