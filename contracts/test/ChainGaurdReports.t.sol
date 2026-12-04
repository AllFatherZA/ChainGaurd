// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ChainGaurdReports} from "../src/ChainGaurdReports.sol";
import {IChainGaurdReports} from
    "../src/interfaces/IChainGaurdReports.sol";
import {Test} from "forge-std/Test.sol";

contract ChainGaurdReportsTest is Test {
    ChainGaurdReports private reports;
    address private reporter = makeAddr("reporter");
    address private wallet = makeAddr("maliciousWallet");
    address private otherUser = makeAddr("otherUser");

    function setUp() public {
        reports = new ChainGaurdReports();
    }

    function testSubmitReportStoresReportAndIndexesWallet() public {
        vm.prank(reporter);
        uint256 reportId = reports.submitReport(wallet, "Phishing campaign", "https://example.com/tx");

        ChainGaurdReports.Report memory report = reports.getReport(reportId);
        uint256[] memory reportIds = reports.getReportIdsByWallet(wallet);
        uint256[] memory reporterReportIds = reports.getReportIdsByReporter(reporter);

        assertEq(reportId, 1);
        assertEq(report.id, 1);
        assertEq(report.wallet, wallet);
        assertEq(report.reporter, reporter);
        assertEq(report.reason, "Phishing campaign");
        assertEq(report.evidence, "https://example.com/tx");
        assertEq(uint256(report.status),uint256(IChainGaurdReports.Status.Pending));
        assertEq(report.createdAt, block.timestamp);
        assertEq(reportIds.length, 1);
        assertEq(reportIds[0], reportId);
        assertEq(reporterReportIds.length, 1);
        assertEq(reporterReportIds[0], reportId);
    }

    function testSubmitReportEmitsEvent() public {
        vm.expectEmit(true, true, true, true);
        emit ChainGaurdReports.ReportSubmitted(1, wallet, reporter, "Scam", "evidence");

        vm.prank(reporter);
        reports.submitReport(wallet, "Scam", "evidence");
    }

    function testMultipleReportsForWalletAreIndexed() public {
        vm.startPrank(reporter);
        reports.submitReport(wallet, "First report", "");
        reports.submitReport(wallet, "Second report", "");
        vm.stopPrank();

        uint256[] memory reportIds = reports.getReportIdsByWallet(wallet);
        assertEq(reportIds.length, 2);
        assertEq(reportIds[0], 1);
        assertEq(reportIds[1], 2);
    }

    function testMultipleReportsByReporterAreIndexed() public {
        vm.startPrank(reporter);
        reports.submitReport(wallet, "First report", "");
        reports.submitReport(otherUser, "Second report", "");
        vm.stopPrank();

        uint256[] memory reportIds = reports.getReportIdsByReporter(reporter);
        assertEq(reportIds.length, 2);
        assertEq(reportIds[0], 1);
        assertEq(reportIds[1], 2);
    }

    function testSubmitReportRejectsZeroWallet() public {
        vm.expectRevert(ChainGaurdReports.InvalidWallet.selector);
        reports.submitReport(address(0), "Scam", "");
    }

    function testSubmitReportRejectsEmptyReason() public {
        vm.expectRevert(ChainGaurdReports.EmptyReason.selector);
        reports.submitReport(wallet, "", "");
    }

    function testOwnerCanReviewReport() public {
        vm.prank(reporter);
        reports.submitReport(wallet, "Scam", "");

        vm.expectEmit(true, false, false, true);
        emit ChainGaurdReports.ReportStatusUpdated(
    1,
    IChainGaurdReports.Status.Reviewed
);
        reports.updateStatus(1, IChainGaurdReports.Status.Reviewed);

        ChainGaurdReports.Report memory report = reports.getReport(1);
        assertEq(uint256(report.status), uint256(IChainGaurdReports.Status.Reviewed));
    }

    function testNonOwnerCannotReviewReport() public {
        vm.prank(reporter);
        reports.submitReport(wallet, "Scam", "");

        vm.prank(otherUser);
        vm.expectRevert(ChainGaurdReports.Unauthorized.selector);
        reports.updateStatus(1, IChainGaurdReports.Status.Rejected);
    }

    function testCannotSetPendingOrReviewMissingReport() public {
        vm.expectRevert(ChainGaurdReports.ReportNotFound.selector);
        reports.updateStatus(1, IChainGaurdReports.Status.Reviewed);

        vm.prank(reporter);
        reports.submitReport(wallet, "Scam", "");

        vm.expectRevert(ChainGaurdReports.InvalidStatus.selector);
        reports.updateStatus(1, IChainGaurdReports.Status.Pending);
    }

    function testOwnerCanTransferOwnership() public {
        reports.transferOwnership(otherUser);

        assertEq(reports.owner(), otherUser);

        vm.expectRevert(ChainGaurdReports.Unauthorized.selector);
        reports.transferOwnership(reporter);
    }

    function testGetMissingReportReverts() public {
        vm.expectRevert(ChainGaurdReports.ReportNotFound.selector);
        reports.getReport(999);
    }
}
