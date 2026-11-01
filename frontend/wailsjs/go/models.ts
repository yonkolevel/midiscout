export namespace devices {
	
	export class MIDIDevice {
	    Name: string;
	    Manufacturer: string;
	    DeviceID: number;
	
	    static createFrom(source: any = {}) {
	        return new MIDIDevice(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.Name = source["Name"];
	        this.Manufacturer = source["Manufacturer"];
	        this.DeviceID = source["DeviceID"];
	    }
	}
	export class ProfileControl {
	    id: string;
	    name: string;
	    controlType: string;
	    channel: number;
	    number: number;
	    minValue: number;
	    maxValue: number;
	    defaultValue: number;
	
	    static createFrom(source: any = {}) {
	        return new ProfileControl(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.controlType = source["controlType"];
	        this.channel = source["channel"];
	        this.number = source["number"];
	        this.minValue = source["minValue"];
	        this.maxValue = source["maxValue"];
	        this.defaultValue = source["defaultValue"];
	    }
	}
	export class Profile {
	    id: string;
	    name: string;
	    description: string;
	    deviceId: string;
	    // Go type: time
	    createdAt: any;
	    // Go type: time
	    updatedAt: any;
	    controls: ProfileControl[];
	
	    static createFrom(source: any = {}) {
	        return new Profile(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.description = source["description"];
	        this.deviceId = source["deviceId"];
	        this.createdAt = this.convertValues(source["createdAt"], null);
	        this.updatedAt = this.convertValues(source["updatedAt"], null);
	        this.controls = this.convertValues(source["controls"], ProfileControl);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class ProfileLibrary {
	    profiles: Profile[];
	    warnings: string[];
	
	    static createFrom(source: any = {}) {
	        return new ProfileLibrary(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.profiles = this.convertValues(source["profiles"], Profile);
	        this.warnings = source["warnings"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

export namespace main {
	
	export class BuildInfo {
	    version: string;
	    commit: string;
	
	    static createFrom(source: any = {}) {
	        return new BuildInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.version = source["version"];
	        this.commit = source["commit"];
	    }
	}
	export class CaptureState {
	    recordingDeviceId: string;
	    initialized: boolean;
	    recordingSession: number;
	    recordingError: string;
	    recordedControls?: devices.ProfileControl[];
	    available: boolean;
	    error: string;
	    capturing: boolean;
	    recording: boolean;
	    revision: number;
	
	    static createFrom(source: any = {}) {
	        return new CaptureState(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.recordingDeviceId = source["recordingDeviceId"];
	        this.initialized = source["initialized"];
	        this.recordingSession = source["recordingSession"];
	        this.recordingError = source["recordingError"];
	        this.recordedControls = this.convertValues(source["recordedControls"], devices.ProfileControl);
	        this.available = source["available"];
	        this.error = source["error"];
	        this.capturing = source["capturing"];
	        this.recording = source["recording"];
	        this.revision = source["revision"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

