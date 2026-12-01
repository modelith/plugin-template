// A small model for the tests. Each element is here to pass or fail one rule.
package Bicycle {
    requirement def StopWithinFiveMeters;
    requirement def CarryOneRider;
    requirement def RideInRain;

    part def Frame;
    part def brake_set;
    part def headLight;  // a capital letter inside the name is not enough
    part def Rear_Light; // a capital letter first is not enough

    satisfy StopWithinFiveMeters by brake_set;
    satisfy CarryOneRider by Frame;

    verification def BrakeTest {
        objective { verify StopWithinFiveMeters; }
    }
}
