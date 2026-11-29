// A small model for the tests. Each element is here to pass or fail one rule.
package Bicycle {
    requirement def StopWithinFiveMeters;
    requirement def CarryOneRider;
    requirement def RideInRain;

    part def Frame;
    part def brake_set;

    satisfy StopWithinFiveMeters by brake_set;
    satisfy CarryOneRider by Frame;

    verification def BrakeTest {
        objective { verify StopWithinFiveMeters; }
    }
}
